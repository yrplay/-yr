import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPng } from 'html-to-image';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  Paperclip,
  Printer,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { ContractClausesEditor } from './ContractClausesEditor';
import {
  InstitutionSettings,
  StaffContractRecord,
  StaffContractRoleKey,
  StaffContractTrackKey,
  User,
  hasFullAccess
} from '../types';
import {
  CONTRACT_TEMPLATE_META,
  formatContractWhatsAppUrl,
  getContractStorageKey,
  getEffectiveTemplate,
  getRoleLabel,
  getStaffContractRecord,
  getTrackLabel,
  hasStaffContractAttachment,
  isSafeAttachmentUrl,
  isStaffContractSigned,
  renderContractBody,
  resolveAdminDisplayName,
  resolveTemplateKey
} from '../utils/staffContracts';
import { optimizeImageFile } from '../utils/imageOptimizer';
import { formatHijriDate, formatHijriShort } from '../utils/hijriDate';

interface StaffContractModalProps {
  isOpen: boolean;
  staffUser: User | null;
  trackKey: StaffContractTrackKey;
  roleOverride?: StaffContractRoleKey;
  settings: InstitutionSettings;
  currentUser: User | null;
  isPrivacyMode: boolean;
  onClose: () => void;
  onSaveContract: (storageKey: string, contract: StaffContractRecord) => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const MAX_INLINE_PDF_BYTES = 160 * 1024;

export const StaffContractModal: React.FC<StaffContractModalProps> = ({
  isOpen,
  staffUser,
  trackKey,
  roleOverride,
  settings,
  currentUser,
  isPrivacyMode,
  onClose,
  onSaveContract,
  showToast
}) => {
  const exportCardRef = useRef<HTMLDivElement | null>(null);
  const privacyBlur = isPrivacyMode ? 'blur-sm select-none' : '';

  const isAdmin = hasFullAccess(currentUser) || !!currentUser?.permissions?.canAccessStaff;
  const roleKey: StaffContractRoleKey =
    roleOverride || (staffUser?.role === 'supervisor' ? 'supervisor' : 'teacher');
  const templateKey = resolveTemplateKey(trackKey, roleKey);
  const templateMeta = CONTRACT_TEMPLATE_META[templateKey];
  const trackLabel = getTrackLabel(trackKey);
  const roleLabel = getRoleLabel(roleKey);
  const defaultAdminName = resolveAdminDisplayName(settings);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [signDate, setSignDate] = useState('');
  const [adminName, setAdminName] = useState(defaultAdminName);
  const [adminApproved, setAdminApproved] = useState(true);
  const [staffAcknowledged, setStaffAcknowledged] = useState(false);
  const [staffSignatureText, setStaffSignatureText] = useState('');
  const [staffSigned, setStaffSigned] = useState(false);
  const [staffSignedAt, setStaffSignedAt] = useState<string | undefined>(undefined);
  const [useCustomBody, setUseCustomBody] = useState(false);
  const [customBody, setCustomBody] = useState('');
  const [showRawCustomEditor, setShowRawCustomEditor] = useState(false);
  const [notes, setNotes] = useState('');

  // Attachment state
  const [attachedFileName, setAttachedFileName] = useState('');
  const [attachedFileDataUrl, setAttachedFileDataUrl] = useState('');
  const [attachedFileUrl, setAttachedFileUrl] = useState('');
  const [attachedFileType, setAttachedFileType] = useState('');
  const [attachedAt, setAttachedAt] = useState<string | undefined>(undefined);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [printModeActive, setPrintModeActive] = useState(false);

  useEffect(() => {
    if (!isOpen || !staffUser) return;
    const existing = getStaffContractRecord(staffUser.id, trackKey, settings);
    const tpl = getEffectiveTemplate(templateKey, settings);
    const todayHijri = formatHijriDate(new Date());

    setStartDate(existing?.startDate || settings.currentHijriMonth || formatHijriShort(new Date()));
    setEndDate(existing?.endDate || 'نهاية الدورة الحالية');
    setSignDate(existing?.signDate || todayHijri);
    setAdminName(existing?.adminName || defaultAdminName);
    setAdminApproved(existing ? Boolean(existing.adminApproved) : true);
    setStaffAcknowledged(Boolean(existing?.staffAcknowledged));
    setStaffSignatureText(existing?.staffSignatureText || '');
    setStaffSigned(Boolean(existing?.staffSigned));
    setStaffSignedAt(existing?.staffSignedAt);
    setUseCustomBody(Boolean(existing?.customBody && existing.customBody.trim()));
    setCustomBody(existing?.customBody || tpl.body);
    setNotes(existing?.notes || '');
    setAttachedFileName(existing?.attachedFileName || '');
    setAttachedFileDataUrl(existing?.attachedFileDataUrl || '');
    setAttachedFileUrl(existing?.attachedFileUrl || '');
    setAttachedFileType(existing?.attachedFileType || '');
    setAttachedAt(existing?.attachedAt);
    setUrlInput('');
    setShowUrlInput(false);
    setShowRawCustomEditor(false);
    setCopiedText(false);
  }, [isOpen, staffUser?.id, trackKey, templateKey]);

  if (!isOpen || !staffUser) return null;

  const activeTemplate = getEffectiveTemplate(templateKey, settings);
  const sourceBody = useCustomBody ? customBody : activeTemplate.body;
  const renderVars = {
    adminName,
    staffName: staffUser.name,
    trackName: trackLabel,
    startDate,
    endDate,
    signDate
  };
  const renderedBody = renderContractBody(sourceBody, renderVars);
  const handleInlineBodyChange = (nextBody: string) => {
    setUseCustomBody(true);
    setCustomBody(nextBody);
  };

  const existingRecord = getStaffContractRecord(staffUser.id, trackKey, settings);
  const currentlySigned = Boolean(
    (staffSigned && staffAcknowledged && staffSignatureText.trim()) ||
      isStaffContractSigned(existingRecord)
  );
  const attachmentHref = isSafeAttachmentUrl(attachedFileDataUrl)
    ? attachedFileDataUrl
    : isSafeAttachmentUrl(attachedFileUrl)
      ? attachedFileUrl
      : '';
  const hasAttachment = Boolean(attachmentHref);
  const isAttachedImage =
    attachmentHref.startsWith('data:image/') ||
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(attachedFileName || attachedFileUrl);

  const buildRecord = (overrides?: Partial<StaffContractRecord>): StaffContractRecord => {
    const nowIso = new Date().toISOString();
    const effectiveSigned =
      overrides?.staffSigned !== undefined ? overrides.staffSigned : staffSigned;
    const effectiveAck =
      overrides?.staffAcknowledged !== undefined ? overrides.staffAcknowledged : staffAcknowledged;
    const effectiveSigText =
      (overrides?.staffSignatureText !== undefined
        ? overrides.staffSignatureText
        : staffSignatureText
      ).trim();
    const isNowSigned = effectiveSigned && effectiveAck && effectiveSigText.length > 0;
    const effectiveAdminApproved =
      overrides?.adminApproved !== undefined ? overrides.adminApproved : adminApproved;

    return {
      id: existingRecord?.id || `contract-${staffUser.id}-${trackKey}`,
      staffId: staffUser.id,
      staffName: staffUser.name,
      staffRole: roleKey,
      trackKey,
      trackName: trackLabel,
      templateKey,
      startDate: startDate.trim(),
      endDate: endDate.trim(),
      signDate: signDate.trim() || formatHijriDate(new Date()),
      adminName: adminName.trim() || defaultAdminName,
      adminApproved: effectiveAdminApproved,
      adminApprovedAt: effectiveAdminApproved
        ? existingRecord?.adminApprovedAt || nowIso
        : undefined,
      staffAcknowledged: effectiveAck,
      staffSignatureText: effectiveSigText,
      staffSigned: isNowSigned,
      staffSignedAt: isNowSigned ? existingRecord?.staffSignedAt || staffSignedAt || nowIso : undefined,
      ...(useCustomBody && customBody.trim() ? { customBody: customBody.trim() } : {}),
      ...(attachedFileName ? { attachedFileName } : {}),
      ...(attachedFileDataUrl ? { attachedFileDataUrl } : {}),
      ...(attachedFileUrl ? { attachedFileUrl } : {}),
      ...(attachedFileType ? { attachedFileType } : {}),
      ...(attachedAt ? { attachedAt } : {}),
      status: isNowSigned ? 'signed' : 'pending',
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      updatedAt: nowIso,
      ...overrides
    };
  };

  const handleSaveDraftOrAdmin = async () => {
    setIsSaving(true);
    try {
      const storageKey = getContractStorageKey(staffUser.id, trackKey);
      const record = buildRecord();
      await onSaveContract(storageKey, record);
      showToast(`تم حفظ بيانات عقد «${staffUser.name}» في السحابة بنجاح`, 'success');
    } catch {
      showToast('تعذر حفظ بيانات العقد، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSignAndApprove = async () => {
    if (!staffAcknowledged) {
      showToast('يرجى تفعيل مربع الإقرار بالاطلاع والموافقة على جميع البنود أولاً', 'error');
      return;
    }
    if (!staffSignatureText.trim()) {
      showToast('يرجى كتابة الاسم للتوقيع الإلكتروني في الحقل المخصص', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const storageKey = getContractStorageKey(staffUser.id, trackKey);
      const record = buildRecord({
        staffAcknowledged: true,
        staffSigned: true,
        staffSignedAt: nowIso,
        status: 'signed',
        signDate: signDate.trim() || formatHijriDate(new Date())
      });
      setStaffSigned(true);
      setStaffSignedAt(nowIso);
      await onSaveContract(storageKey, record);
      showToast(`تم اعتماد وتوقيع عقد «${staffUser.name}» وحفظه سحابياً بنجاح`, 'success');
    } catch {
      showToast('تعذر اعتماد التوقيع، يرجى المحاولة مرة أخرى', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const isImage = file.type.startsWith('image/');
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isImage && !isPdf) {
      showToast('يرجى اختيار ملف صورة (PNG / JPG) أو ملف PDF فقط', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('حجم الملف كبير جداً (الحد الأقصى 5 ميجابايت)', 'error');
      return;
    }

    try {
      if (isImage) {
        const compressed = await optimizeImageFile(file, 900, 1200, 85_000);
        const nowIso = new Date().toISOString();
        setAttachedFileName(file.name);
        setAttachedFileDataUrl(compressed);
        setAttachedFileUrl('');
        setAttachedFileType(file.type || 'image/jpeg');
        setAttachedAt(nowIso);
        showToast('تم تجهيز صورة العقد الموقّع — اضغطي حفظ لتثبيتها في السحابة', 'info');
      } else {
        if (file.size > MAX_INLINE_PDF_BYTES) {
          showToast(
            'حجم ملف PDF يتجاوز 160 كيلوبايت للمزامنة الفورية داخل Firestore؛ يمكنكِ رفعه على Drive وإلصاق الرابط مباشرة عبر خيار «رابط ملف»',
            'error'
          );
          setShowUrlInput(true);
          return;
        }
        const reader = new FileReader();
        reader.onload = ev => {
          const dataUrl = String(ev.target?.result || '');
          if (dataUrl.startsWith('data:application/pdf')) {
            setAttachedFileName(file.name);
            setAttachedFileDataUrl(dataUrl);
            setAttachedFileUrl('');
            setAttachedFileType('application/pdf');
            setAttachedAt(new Date().toISOString());
            showToast('تم إرفاق ملف PDF بنجاح — اضغطي حفظ لتثبيته في السحابة', 'info');
          }
        };
        reader.readAsDataURL(file);
      }
    } catch {
      showToast('تعذرت قراءة أو معالجة الملف المرفق', 'error');
    }
  };

  const handleAttachExternalUrl = () => {
    const trimmed = urlInput.trim();
    if (!isSafeAttachmentUrl(trimmed) || trimmed.startsWith('data:')) {
      showToast('يرجى إدخال رابط HTTPS أو HTTP صالح لملف العقد الموقّع', 'error');
      return;
    }
    setAttachedFileName('ملف عقد موقّع (رابط خارجي)');
    setAttachedFileUrl(trimmed);
    setAttachedFileDataUrl('');
    setAttachedFileType('url');
    setAttachedAt(new Date().toISOString());
    setUrlInput('');
    setShowUrlInput(false);
    showToast('تم إرفاق الرابط — اضغطي حفظ لتثبيته في السحابة', 'info');
  };

  const handleRemoveAttachment = () => {
    setAttachedFileName('');
    setAttachedFileDataUrl('');
    setAttachedFileUrl('');
    setAttachedFileType('');
    setAttachedAt(undefined);
  };

  const handleCopyText = async () => {
    const fullText = `${activeTemplate.title}\n${renderedBody}\n\nالطرف الأول (إدارة المقرأة): ${adminName} ${adminApproved ? '✓ معتمد' : '(بانتظار الاعتماد)'}\nالطرف الثاني (${roleLabel}): ${staffUser.name} ${currentlySigned ? `— التوقيع الإلكتروني: ${staffSignatureText}` : '(بانتظار التوقيع)'}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullText);
      } else {
        const el = document.createElement('textarea');
        el.value = fullText;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedText(true);
      showToast('تم نسخ نص العقد والتعهد بنجاح', 'success');
      setTimeout(() => setCopiedText(false), 2400);
    } catch {
      showToast('تعذر النسخ التلقائي، يرجى تحديد النص ونسخه يدوياً', 'error');
    }
  };

  const handleExportPng = async () => {
    const el = exportCardRef.current;
    if (!el || isExportingPng) return;
    setIsExportingPng(true);
    try {
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      const options = {
        cacheBust: false,
        pixelRatio: 2,
        backgroundColor: '#FCFAF8',
        filter: (node: Node) => {
          if (node instanceof HTMLElement && node.dataset?.exportIgnore === 'true') {
            return false;
          }
          return true;
        }
      };
      let dataUrl = '';
      try {
        dataUrl = await toPng(el, options);
      } catch {
        dataUrl = await toPng(el, { ...options, skipFonts: true });
      }
      const link = document.createElement('a');
      const safeName = (staffUser.name || 'staff').replace(/\s+/g, '-');
      link.download = `عقد-تكليف-${safeName}-${trackKey}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('تم تحميل العقد بصيغة PNG بدقة عالية بنجاح', 'success');
    } catch {
      showToast('تعذر تصدير العقد كصورة، يمكنكِ استخدام خيار طباعة / PDF', 'error');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handlePrintPdf = () => {
    setPrintModeActive(true);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintModeActive(false), 400);
    }, 150);
  };

  const whatsAppSummaryText = `السلام عليكم ورحمة الله وبركاته،\nعزيزتي ${staffUser.name}،\nنرفق لكِ تفاصيل ${activeTemplate.title} في مقرأة غيث الغيم:\n- المدة: من ${startDate || '—'} إلى ${endDate || '—'}\n- الحالة: ${currentlySigned ? 'عقد موقّع ✓' : 'بانتظار مراجعتكِ وتوقيعكِ الإلكتروني داخل المنصة'}\n\n${renderedBody}`;
  const whatsAppUrl = formatContractWhatsAppUrl(staffUser.phone, whatsAppSummaryText);

  const modalNode = (
    <div
      className={`fixed inset-0 z-50 bg-stone-900/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-150 ${
        printModeActive ? 'contract-print-overlay' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-contract-modal-title"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl max-w-4xl w-full border border-[#E8DFD8] shadow-2xl overflow-hidden flex flex-col max-h-[94vh] contract-print-dialog">
        {/* Modal Header (hidden in print) */}
        <div className="no-print px-5 sm:px-6 py-4 bg-[#FCFAF8] border-b border-[#E8DFD8] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FBF1F3] border border-[#E8D5D8] text-[#8E5364] flex items-center justify-center shrink-0">
              <FileSignature className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="staff-contract-modal-title"
                  className="text-base sm:text-lg font-bold text-stone-900 font-quran truncate"
                >
                  {activeTemplate.title}
                </h3>
                {currentlySigned ? (
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold whitespace-nowrap">
                    عقد موقّع ✓
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-300 text-[11px] font-bold whitespace-nowrap">
                    بانتظار توقيع العقد
                  </span>
                )}
              </div>
              <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className={`font-bold text-stone-700 privacy-teacher-name ${privacyBlur}`}>
                  {staffUser.name}
                </span>
                <span aria-hidden="true">·</span>
                <span>{roleLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{trackLabel}</span>
                {hasAttachment && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 font-bold">ملف مرفق ✓</span>
                  </>
                )}
              </div>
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

        {/* Quick Export & Share Toolbar (hidden in print) */}
        <div className="no-print px-5 sm:px-6 py-3 bg-white border-b border-stone-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPng}
              disabled={isExportingPng}
              className="px-3.5 py-2 rounded-xl bg-[#8E5364] hover:bg-[#744251] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{isExportingPng ? 'جاري التصدير...' : 'حفظ كصورة (PNG)'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-3.5 py-2 rounded-xl bg-[#FAF6F2] hover:bg-[#EFE3DA] text-[#7B3F30] border border-[#E2D5CC] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة / PDF</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyText}
              className="px-3 py-2 rounded-xl bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedText ? 'تم النسخ' : 'نسخ نص العقد'}</span>
            </button>

            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-[#2D5A43] hover:bg-[#234835] text-white text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>إرسال عبر واتساب</span>
            </a>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 contract-print-body">
          {/* 1. Branded Official Contract Card (Rendered as PNG & Printed as PDF) */}
          <div
            ref={exportCardRef}
            dir="rtl"
            className="contract-export-surface bg-[#FCFAF8] border-2 border-[#E2D5CC] rounded-3xl p-5 sm:p-8 space-y-6 text-stone-900"
          >
            {/* Card Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[#E8DFD8] pb-5">
              <div className="flex items-center gap-3.5">
                {settings.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={settings.name || 'مقرأة غيث الغيم'}
                    className="w-14 h-14 rounded-2xl object-contain bg-white border border-[#E8DFD8] p-1.5 shrink-0"
                    crossOrigin="anonymous"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[#8E5364] text-white flex items-center justify-center font-quran text-xl font-bold shrink-0">
                    غ
                  </div>
                )}
                <div>
                  <div className="text-xs font-bold text-[#9A5643]">
                    {settings.name ? `مقرأة ${settings.name}` : 'مقرأة غيث الغيم'}
                  </div>
                  <h4 className="text-lg sm:text-xl font-bold text-stone-900 font-quran mt-0.5">
                    {activeTemplate.title}
                  </h4>
                  <div className="text-[11px] text-stone-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>{trackLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{roleLabel}</span>
                  </div>
                </div>
              </div>

              <div className="text-right sm:text-left text-[11px] text-stone-600 space-y-1 shrink-0">
                <div>
                  <span className="text-stone-400">مدة التكليف: </span>
                  <span className={`font-bold text-stone-800 privacy-text-blur ${privacyBlur}`}>
                    من {startDate || '—'} إلى {endDate || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400">تاريخ التحرير: </span>
                  <span className={`font-bold text-stone-800 privacy-text-blur ${privacyBlur}`}>
                    {signDate || '—'}
                  </span>
                </div>
                <div className="font-bold text-[#2D5A43]">
                  {currentlySigned ? 'الحالة: معتمد وموقّع ✓' : 'الحالة: بانتظار التوقيع'}
                </div>
              </div>
            </div>

            {/* Contract Body */}
            {isAdmin && !isExportingPng && !printModeActive ? (
              <div className="space-y-3">
                <div
                  data-export-ignore="true"
                  className="no-print flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-[#EFE8E2]"
                >
                  <span className="text-[11px] font-bold text-[#7B3F30]">
                    {useCustomBody
                      ? 'تم تخصيص بنود هذا العقد لهذه العضوة — اضغطي حفظ بالأسفل لاعتماده سحابياً'
                      : 'انقري أيقونة التعديل أو الحذف على أي بند لتعديله مباشرة، أو أضيفي بنوداً جديدة'}
                  </span>
                  {useCustomBody && (
                    <button
                      type="button"
                      onClick={() => {
                        setUseCustomBody(false);
                        setCustomBody(activeTemplate.body);
                      }}
                      className="text-[11px] font-bold text-[#8E5364] hover:text-[#744251] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>استعادة القالب الموحد</span>
                    </button>
                  )}
                </div>
                <ContractClausesEditor
                  body={sourceBody}
                  onChangeBody={handleInlineBodyChange}
                  variant="document"
                  canEdit={true}
                  showPlaceholders={true}
                  resolveDisplayText={raw => renderContractBody(raw, renderVars)}
                  privacyBlurClass={privacyBlur}
                />
              </div>
            ) : (
              <div className="whitespace-pre-line text-xs sm:text-[13px] text-stone-800 leading-8 text-justify">
                {renderedBody}
              </div>
            )}

            {/* Dual-Party Signature Section */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t-2 border-[#E8DFD8]">
              {/* Party 1: Administration */}
              <div className="p-4 rounded-2xl bg-white border border-[#E8DFD8] space-y-2 text-center">
                <div className="text-[11px] font-bold text-[#9A5643]">
                  الطرف الأول · إدارة المقرأة
                </div>
                <div className={`text-sm font-bold text-stone-900 privacy-teacher-name ${privacyBlur}`}>
                  {adminName}
                </div>
                <div className="min-h-[44px] flex items-center justify-center">
                  {settings.leaderSignatureUrl ? (
                    <img
                      src={settings.leaderSignatureUrl}
                      alt="توقيع إدارة المقرأة"
                      className="h-11 object-contain"
                      crossOrigin="anonymous"
                    />
                  ) : adminApproved ? (
                    <div className="text-lg font-quran font-bold text-[#8E5364]">
                      {adminName}
                    </div>
                  ) : (
                    <span className="text-[11px] text-stone-400">بانتظار اعتماد الإدارة</span>
                  )}
                </div>
                <div className="text-[11px] font-bold">
                  {adminApproved ? (
                    <span className="text-emerald-700">معتمد من إدارة المقرأة ✓</span>
                  ) : (
                    <span className="text-amber-700">بانتظار اعتماد الطرف الأول</span>
                  )}
                </div>
              </div>

              {/* Party 2: Supervisor / Teacher */}
              <div className="p-4 rounded-2xl bg-white border border-[#E8DFD8] space-y-2 text-center">
                <div className="text-[11px] font-bold text-[#9A5643]">
                  الطرف الثاني · {roleLabel}
                </div>
                <div className={`text-sm font-bold text-stone-900 privacy-teacher-name ${privacyBlur}`}>
                  {staffUser.name}
                </div>
                <div className="min-h-[44px] flex items-center justify-center">
                  {currentlySigned && staffSignatureText.trim() ? (
                    <div className={`text-lg font-quran font-bold text-[#2D5A43] privacy-teacher-name ${privacyBlur}`}>
                      {staffSignatureText}
                    </div>
                  ) : staffUser.signatureUrl ? (
                    <img
                      src={staffUser.signatureUrl}
                      alt="توقيع العضوة"
                      className="h-11 object-contain opacity-60"
                      crossOrigin="anonymous"
                    />
                  ) : (
                    <span className="text-[11px] text-stone-400">لم يُوقَّع بعد</span>
                  )}
                </div>
                <div className="text-[11px] font-bold">
                  {currentlySigned ? (
                    <span className={`text-emerald-700 privacy-text-blur ${privacyBlur}`}>
                      موقّع إلكترونياً ✓ {staffSignedAt ? `· ${formatHijriShort(staffSignedAt)}` : ''}
                    </span>
                  ) : (
                    <span className="text-amber-700">بانتظار إقرار وتوقيع العضوة</span>
                  )}
                </div>
              </div>
            </div>

            <div className="text-center text-[10px] text-stone-400 pt-2 border-t border-[#EFE8E2]">
              وثيقة تنظيمية رسمية صادرة من منصة مقرأة غيث الغيم · {templateMeta.trackLabel}
            </div>
          </div>

          {/* 2. Editable Controls (Hidden in PNG & Print) */}
          <div className="no-print space-y-4">
            {/* Duration & Date Settings */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#FCFAF8] border border-[#E8DFD8] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs sm:text-sm font-bold text-stone-900">
                  مدة التكليف وبيانات الطرفين
                </h5>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!useCustomBody) {
                        setCustomBody(activeTemplate.body);
                        setUseCustomBody(true);
                      }
                      setShowRawCustomEditor(prev => !prev);
                    }}
                    className="text-[11px] font-bold text-[#8E5364] hover:text-[#744251] underline cursor-pointer"
                  >
                    {showRawCustomEditor ? 'إخفاء محرر النص الكامل' : 'تحرير النص الكامل لهذه العضوة'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    مدة التكليف — من:
                  </label>
                  <input
                    type="text"
                    value={startDate}
                    disabled={!isAdmin && currentlySigned}
                    onChange={e => setStartDate(e.target.value)}
                    placeholder="مثال: 1 رجب 1448 هـ"
                    className={`w-full px-3 py-2 rounded-xl border border-[#DFCEBF] bg-white text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#8E5364] ${privacyBlur}`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    إلى:
                  </label>
                  <input
                    type="text"
                    value={endDate}
                    disabled={!isAdmin && currentlySigned}
                    onChange={e => setEndDate(e.target.value)}
                    placeholder="مثال: 30 شعبان 1448 هـ"
                    className={`w-full px-3 py-2 rounded-xl border border-[#DFCEBF] bg-white text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#8E5364] ${privacyBlur}`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    تاريخ التوقيع:
                  </label>
                  <input
                    type="text"
                    value={signDate}
                    onChange={e => setSignDate(e.target.value)}
                    placeholder="مثال: 17 جمادى الآخرة 1448 هـ"
                    className={`w-full px-3 py-2 rounded-xl border border-[#DFCEBF] bg-white text-xs font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#8E5364] ${privacyBlur}`}
                  />
                </div>
              </div>

              {/* Per-person raw text editor override */}
              {showRawCustomEditor && isAdmin && (
                <div className="space-y-2 pt-2 border-t border-[#E8DFD8]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#7B3F30]">
                      محرر النص الكامل المخصص لـ {staffUser.name} فقط (لا يغيّر القالب العام):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUseCustomBody(false);
                        setCustomBody(activeTemplate.body);
                      }}
                      className="text-[11px] text-stone-500 hover:text-stone-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>استعادة من القالب</span>
                    </button>
                  </div>
                  <textarea
                    rows={8}
                    value={sourceBody}
                    onChange={e => handleInlineBodyChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFCEBF] bg-white text-xs leading-7 text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
                  />
                </div>
              )}

              {/* Party 1 Approval (Admin) */}
              <div className="pt-3 border-t border-[#E8DFD8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <ShieldCheck className="w-4 h-4 text-[#8E5364] shrink-0" />
                  <span className="font-bold text-stone-800">الطرف الأول (إدارة المقرأة):</span>
                  <input
                    type="text"
                    value={adminName}
                    disabled={!isAdmin}
                    onChange={e => setAdminName(e.target.value)}
                    className={`px-2.5 py-1 rounded-lg border border-[#DFCEBF] bg-white text-xs font-bold text-stone-900 focus:outline-none focus:ring-1 focus:ring-[#8E5364] privacy-teacher-name ${privacyBlur}`}
                  />
                </div>

                <label className={`inline-flex items-center gap-2 text-xs font-bold ${isAdmin ? 'cursor-pointer' : 'opacity-75'}`}>
                  <input
                    type="checkbox"
                    checked={adminApproved}
                    disabled={!isAdmin}
                    onChange={e => setAdminApproved(e.target.checked)}
                    className="w-4 h-4 accent-[#8E5364] rounded"
                  />
                  <span className="text-stone-700">اعتماد إدارة المقرأة</span>
                </label>
              </div>
            </div>

            {/* Party 2 Electronic Signature */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#E2D5CC] space-y-3">
              <h5 className="text-xs sm:text-sm font-bold text-stone-900 flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-[#2D5A43]" />
                <span>الطرف الثاني ({roleLabel}) — الإقرار والتوقيع الإلكتروني</span>
              </h5>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF6F2] border border-[#E8DFD8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffAcknowledged}
                  onChange={e => setStaffAcknowledged(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#2D5A43] rounded shrink-0"
                />
                <span className="text-xs font-bold text-stone-800 leading-relaxed">
                  أقرّ باطلاعي على جميع البنود والمهام وموافقتي عليها
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 mb-1">
                    التوقيع الإلكتروني (كتابة الاسم الثلاثي أو المعتمد):
                  </label>
                  <input
                    type="text"
                    value={staffSignatureText}
                    onChange={e => setStaffSignatureText(e.target.value)}
                    placeholder={`مثال: ${staffUser.name}`}
                    className={`w-full px-3.5 py-2.5 rounded-xl border border-[#DFCEBF] bg-[#FCFAF8] focus:bg-white text-sm font-quran font-bold text-[#2D5A43] focus:outline-none focus:ring-2 focus:ring-[#2D5A43] privacy-teacher-name ${privacyBlur}`}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSignAndApprove}
                  disabled={isSaving || !staffAcknowledged || !staffSignatureText.trim()}
                  className="px-5 py-2.5 rounded-xl bg-[#2D5A43] hover:bg-[#234835] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSaving ? 'جاري الاعتماد...' : 'اعتماد وتوقيع العقد'}</span>
                </button>
              </div>
            </div>

            {/* Signed File Attachment */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#FCFAF8] border border-[#E8DFD8] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-[#9A5643]" />
                  <h5 className="text-xs sm:text-sm font-bold text-stone-900">
                    إرفاق عقد موقّع (صورة / PDF / رابط)
                  </h5>
                  {hasAttachment && (
                    <span className="text-[11px] font-bold text-emerald-700">ملف مرفق ✓</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 rounded-xl bg-white hover:bg-stone-50 text-[#7B3F30] border border-[#DFCEBF] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع ملف (PNG/JPG/PDF)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      onChange={handleUploadAttachment}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowUrlInput(prev => !prev)}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>رابط ملف</span>
                  </button>
                </div>
              </div>

              {showUrlInput && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={urlInput}
                    onChange={e => setUrlInput(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="flex-1 px-3 py-2 rounded-xl border border-[#DFCEBF] bg-white text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
                  />
                  <button
                    type="button"
                    onClick={handleAttachExternalUrl}
                    className="px-4 py-2 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    إرفاق الرابط
                  </button>
                </div>
              )}

              {hasAttachment && (
                <div className="p-3 rounded-xl bg-white border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isAttachedImage ? (
                      <img
                        src={attachmentHref}
                        alt={attachedFileName || 'معاينة العقد المرفق'}
                        className="w-12 h-12 rounded-lg object-cover border border-stone-200 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                        <FileCheck2 className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-stone-900 truncate">
                        {attachedFileName || 'ملف عقد موقّع'}
                      </div>
                      {attachedAt && (
                        <div className={`text-[10px] text-stone-500 privacy-text-blur ${privacyBlur}`}>
                          تاريخ الإرفاق: {formatHijriShort(attachedAt)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {attachedFileDataUrl ? (
                      <a
                        href={attachedFileDataUrl}
                        download={attachedFileName || `عقد-${staffUser.name}`}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>تحميل / معاينة</span>
                      </a>
                    ) : (
                      <a
                        href={attachmentHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>فتح الملف</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleRemoveAttachment}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"
                      title="إزالة المرفق"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Optional sensitive notes (Admin) */}
            {isAdmin && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-stone-600">
                  ملاحظات إدارية خاصة بالعقد (تخضع لوضع الخصوصية):
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="مثال: مجدد للدورة الحالية — تم استلام النسخة الموقعة"
                  className={`w-full px-3.5 py-2 rounded-xl border border-stone-200 bg-white text-xs text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#8E5364] privacy-text-blur ${privacyBlur}`}
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer (hidden in print) */}
        <div className="no-print px-5 sm:px-6 py-4 bg-[#FCFAF8] border-t border-[#E8DFD8] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 hover:bg-stone-100 transition cursor-pointer"
          >
            إغلاق
          </button>

          <button
            type="button"
            onClick={handleSaveDraftOrAdmin}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isSaving ? 'جاري الحفظ...' : 'حفظ بيانات العقد والمرفق'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
