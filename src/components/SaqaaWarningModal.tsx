import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, MessageCircle, X } from 'lucide-react';
import {
  buildSaqaaWarningMessage,
  formatSaqaaWhatsAppDigits,
  SaqaaComplianceLevel
} from '../utils/saqaaWarnings';

export interface SaqaaWarningModalTarget {
  studentId: string;
  studentName: string;
  circleName?: string;
  phone?: string;
  badgeText: string;
  severity: Exclude<SaqaaComplianceLevel, 'ok'>;
  reasonText: string;
}

interface SaqaaWarningModalProps {
  target: SaqaaWarningModalTarget | null;
  onClose: () => void;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const SaqaaWarningModal: React.FC<SaqaaWarningModalProps> = ({
  target,
  onClose,
  showToast
}) => {
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!target) {
      setMessage('');
      setCopied(false);
      return;
    }
    setMessage(buildSaqaaWarningMessage(target.studentName, target.reasonText));
    setCopied(false);
  }, [target]);

  if (!target) return null;

  const whatsappDigits = formatSaqaaWhatsAppDigits(target.phone);
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(message)}`
    : null;

  const isAmber = target.severity === 'warning';

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
      } else {
        const area = document.createElement('textarea');
        area.value = message;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopied(true);
      showToast?.(`تم نسخ رسالة التنبيه للطالبة «${target.studentName}» بنجاح`, 'success');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast?.('تعذر نسخ الرسالة تلقائياً، يرجى تحديد النص ونسخه يدوياً', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saqaa-warning-modal-title"
    >
      <div className="bg-white rounded-3xl max-w-lg w-full border border-[#E8DFD8] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#FCFAF8] border-b border-[#E8DFD8] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${isAmber ? 'text-amber-700' : 'text-rose-700'}`}
              />
              <h3
                id="saqaa-warning-modal-title"
                className="text-base font-bold text-stone-900 font-quran"
              >
                رسالة تنبيه ومتابعة قبل الاستبعاد
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
              <span className="font-bold text-[#8E5364] privacy-student-name">{target.studentName}</span>
              {target.circleName && (
                <>
                  <span aria-hidden="true" className="text-stone-300">·</span>
                  <span>{target.circleName}</span>
                </>
              )}
              <span
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                  isAmber
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-rose-50 text-rose-700 border-rose-300'
                }`}
              >
                {target.badgeText}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 transition cursor-pointer shrink-0"
            aria-label="إغلاق النافذة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="text-xs text-stone-600 bg-[#FAF6F2] border border-[#E8DFD8] rounded-2xl p-3">
            <span className="font-bold text-stone-800 block mb-0.5">سبب التنبيه المرصود:</span>
            <span>{target.reasonText}</span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="saqaa-warning-textarea"
              className="block text-xs font-bold text-stone-800"
            >
              نص رسالة التنبيه (قابلة للتعديل قبل النسخ أو الإرسال):
            </label>
            <textarea
              id="saqaa-warning-textarea"
              rows={4}
              value={message}
              onChange={e => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-white border border-[#DFCEBF] rounded-2xl text-xs sm:text-sm text-stone-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 py-2 bg-[#8E5364] hover:bg-[#744251] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95 whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'تم النسخ' : 'نسخ الرسالة'}</span>
              </button>

              {whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-[#2D5A43] hover:bg-[#234735] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition active:scale-95 whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>إرسال عبر واتساب</span>
                </a>
              ) : (
                <span className="px-3 py-2 bg-stone-100 text-stone-400 border border-stone-200 rounded-xl text-[11px] font-semibold">
                  لا يوجد رقم جوال مسجل للواتساب
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
