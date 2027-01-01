import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  Circle,
  InstitutionSettings,
  isMishkatTrack,
  isSaqaaTrack,
  StaffContractRecord,
  StaffContractRoleKey,
  StaffContractTemplate,
  StaffContractTemplateKey,
  StaffContractTrackKey,
  Track,
  User
} from '../types';

export const CONTRACT_PLACEHOLDERS: Array<{ token: string; label: string }> = [
  { token: '{{adminName}}', label: 'اسم إدارة المقرأة' },
  { token: '{{staffName}}', label: 'اسم المشرفة / المعلمة' },
  { token: '{{trackName}}', label: 'اسم المسار' },
  { token: '{{startDate}}', label: 'تاريخ بداية التكليف' },
  { token: '{{endDate}}', label: 'تاريخ نهاية التكليف' },
  { token: '{{signDate}}', label: 'تاريخ التوقيع' }
];

export const CONTRACT_TEMPLATE_META: Record<
  StaffContractTemplateKey,
  {
    key: StaffContractTemplateKey;
    trackKey: StaffContractTrackKey;
    roleKey: StaffContractRoleKey;
    shortTabLabel: string;
    trackLabel: string;
    roleLabel: string;
    defaultTitle: string;
  }
> = {
  mishkat_supervisor: {
    key: 'mishkat_supervisor',
    trackKey: 'mishkat',
    roleKey: 'supervisor',
    shortTabLabel: 'مشرفة — مشكاة الغيم',
    trackLabel: 'مسار مشكاة الغيم',
    roleLabel: 'مشرفة حلقات',
    defaultTitle: 'عقد تكليف مشرفة — مسار مشكاة الغيم'
  },
  saqaa_supervisor: {
    key: 'saqaa_supervisor',
    trackKey: 'saqaa',
    roleKey: 'supervisor',
    shortTabLabel: 'مشرفة — سقاء الغيم',
    trackLabel: 'مسار سقاء الغيم',
    roleLabel: 'مشرفة حلقات',
    defaultTitle: 'عقد تكليف مشرفة — مسار سقاء الغيم'
  },
  mishkat_teacher: {
    key: 'mishkat_teacher',
    trackKey: 'mishkat',
    roleKey: 'teacher',
    shortTabLabel: 'معلمة — مشكاة الغيم',
    trackLabel: 'مسار مشكاة الغيم',
    roleLabel: 'معلمة حلقة',
    defaultTitle: 'عقد تكليف معلمة — مسار مشكاة الغيم'
  },
  saqaa_teacher: {
    key: 'saqaa_teacher',
    trackKey: 'saqaa',
    roleKey: 'teacher',
    shortTabLabel: 'معلمة — سقاء الغيم',
    trackLabel: 'مسار سقاء الغيم',
    roleLabel: 'معلمة حلقة',
    defaultTitle: 'عقد تكليف معلمة — مسار سقاء الغيم'
  }
};

export const ALL_CONTRACT_TEMPLATE_KEYS: StaffContractTemplateKey[] = [
  'mishkat_supervisor',
  'saqaa_supervisor',
  'mishkat_teacher',
  'saqaa_teacher'
];

export const DEFAULT_ADMIN_NAME = 'أ. ريفة المنصوري';

export const DEFAULT_CONTRACT_TEMPLATES: Record<StaffContractTemplateKey, StaffContractTemplate> = {
  mishkat_supervisor: {
    id: 'tpl-mishkat-supervisor',
    key: 'mishkat_supervisor',
    trackKey: 'mishkat',
    roleKey: 'supervisor',
    title: 'عقد تكليف مشرفة — مسار مشكاة الغيم',
    updatedAt: '2026-01-01T00:00:00.000Z',
    body: `مقرأة غيث الغيم | مسار مشكاة الغيم

تم الاتفاق بين إدارة مقرأة غيث الغيم، ممثلةً بـ: {{adminName}}، والطرف الثاني الأستاذة: {{staffName}}، للعمل بصفة مشرفة حلقات في {{trackName}}، لمدة تبدأ من {{startDate}} وتنتهي في {{endDate}}، وذلك وفق البنود التالية:

أولاً: المهام والالتزامات
1. متابعة حضور وانضباط الطالبات والمعلمات في حلقات مسار مشكاة الغيم يومياً، ورصد حالات الغياب والاستئذان والتأخر بدقة.
2. التحقق من التزام الحلقات بشروط الحفظ المتقن ومقدار التسميع والمراجعة الصغرى ومراجعة التمكين المعتمدة في الدليل.
3. متابعة واجبات التجويد «أتقني» وتحدي الخميس والمراجعة الثنائية، والتأكد من تصحيحها ورصد درجاتها في الوقت المحدد.
4. التنسيق والإشراف على لجان الاختبارات الشهرية ومراجعة نتائج الطالبات واعتماد التقارير الدورية قبل رفعها للإدارة.
5. دعم المعلمات وتوجيههن وتيسير سبل التواصل معهن لحل أي عوائق تعليمية أو إدارية داخل الحلقات.
6. متابعة الطالبات المتعثرات أو كثيرات الغياب والتواصل معهن بأسلوب تربوي محفّز لرفع نسب الاستمرار والإتقان.
7. رفع التقارير الدورية وملاحظات التطوير لإدارة المقرأة في مواعيدها المحددة، والمحافظة على دقة بيانات المنصة.
8. الالتزام بالسرية التامة لبيانات الطالبات والكادر وخطط المقرأة وعدم مشاركتها خارج نطاق العمل الرسمي.

ثانياً: أحكام التكليف
- يبدأ سريان هذا التكليف من {{startDate}} وحتى {{endDate}}، ويجدد باتفاق الطرفين.
- تلتزم المشرفة بالضوابط المنهجية والإدارية المعتمدة في مقرأة غيث الغيم، وبالتعاون الإيجابي مع إدارة المقرأة وزميلاتها.
- في حال الرغبة بالاعتذار عن إكمال المدة، يُشترط إبلاغ الإدارة خطياً قبل وقت كافٍ (لا يقل عن أسبوعين) لضمان سلاسة انتقال المهام.
- يحتفظ هذا العقد بصفته الإدارية والتنظيمية الرسمية بمجرد اعتماده وتوقيعه من الطرفين.

الإقرار والتعهد
أقرّ أنا الأستاذة {{staffName}} باطلاعي الكامل على جميع البنود والمهام المذكورة أعلاه في {{trackName}}، وأتعهد بأدائها بأمانة وإتقان واحتساب، والمحافظة على سرية البيانات وقيم المقرأة.

حُرّر في تاريخ: {{signDate}}`
  },
  saqaa_supervisor: {
    id: 'tpl-saqaa-supervisor',
    key: 'saqaa_supervisor',
    trackKey: 'saqaa',
    roleKey: 'supervisor',
    title: 'عقد تكليف مشرفة — مسار سقاء الغيم',
    updatedAt: '2026-01-01T00:00:00.000Z',
    body: `مقرأة غيث الغيم | مسار سقاء الغيم

تم الاتفاق بين إدارة مقرأة غيث الغيم، ممثلةً بـ: {{adminName}}، والطرف الثاني الأستاذة: {{staffName}}، للعمل بصفة مشرفة حلقات في {{trackName}}، لمدة تبدأ من {{startDate}} وتنتهي في {{endDate}}، وذلك وفق البنود التالية:

أولاً: المهام والالتزامات
1. متابعة التزام الطالبات بإرسال البطاقة اليومية (الحفظ الذاتي لمدة 5 أيام أسبوعياً) ورصد حالات الإنجاز أو الغياب بعذر أو بدون عذر.
2. التحقق من توثيق الإنجاز المبكر ضمن الوقت المعتمد (من 5 فجراً حتى 5 عصراً) والمراجعة التراكمية اليومية.
3. الإشراف على سير الجلسات الأسبوعية للتسميع في كل مجموعة والتأكد من رصد الحضور والتقييم بدقة.
4. متابعة نظام الإنذارات والتنبيه قبل الاستبعاد (عند غياب بطاقتين بدون عذر أو غياب جلسة أسبوعية بدون عذر) والتواصل التربوي مع الطالبات قبل اتخاذ أي إجراء إداري.
5. دعم معلمات المجموعات ومراجعة درجات التحديات المستمرة والاختبار الختامي ومطابقتها مع معايير الدرجات المعتمدة.
6. رفع التقارير الدورية لإدارة المقرأة حول نسب الإنجاز والاستمرار وتحديات الطالبات.
7. الالتزام التام بسرية بيانات الطالبات والكادر وخطط المقرأة وعدم تداولها خارج إطار العمل.

ثانياً: أحكام التكليف
- يبدأ سريان هذا التكليف من {{startDate}} وحتى {{endDate}}، ويجدد باتفاق الطرفين.
- تلتزم المشرفة بالضوابط المنهجية المعتمدة في مسار سقاء الغيم (الحفظ الذاتي + الجلسة الأسبوعية).
- عند الرغبة بالاعتذار عن الاستمرار، يُبلغ الطرف الأول قبل أسبوعين على الأقل لضمان استمرارية متابعة المجموعات.

الإقرار والتعهد
أقرّ أنا الأستاذة {{staffName}} باطلاعي الكامل على جميع البنود والمهام المذكورة أعلاه في {{trackName}}، وأتعهد بأدائها بأمانة وإتقان واحتساب، والمحافظة على سرية البيانات وقيم المقرأة.

حُرّر في تاريخ: {{signDate}}`
  },
  mishkat_teacher: {
    id: 'tpl-mishkat-teacher',
    key: 'mishkat_teacher',
    trackKey: 'mishkat',
    roleKey: 'teacher',
    title: 'عقد تكليف معلمة — مسار مشكاة الغيم',
    updatedAt: '2026-01-01T00:00:00.000Z',
    body: `مقرأة غيث الغيم | مسار مشكاة الغيم

تم الاتفاق بين إدارة مقرأة غيث الغيم، ممثلةً بـ: {{adminName}}، والطرف الثاني الأستاذة: {{staffName}}، للعمل بصفة معلمة حلقة في {{trackName}}، لمدة تبدأ من {{startDate}} وتنتهي في {{endDate}}، وذلك وفق البنود التالية:

أولاً: المهام والالتزامات
1. الالتزام بمواعيد الحلقة المعتمدة وتسميع الطالبات وفق خططهن الفردية ومقدار الحفظ الجديد والمراجعة المقرر.
2. تطبيق شروط الحفظ المتقن ودليل الإتقان، وتصحيح التلاوة وأحكام التجويد بأسلوب تربوي حكيم ومحفّز.
3. رصد الحضور والتحضير المبكر والأوجه والأخطاء والدرجات في منصة المقرأة بشكل يومي ومنتظم.
4. متابعة واجبات التجويد «أتقني» وتحدي الخميس والمراجعة الثنائية وتقييم مشاركات الطالبات في وقتها.
5. تهيئة الطالبات للاختبارات الشهرية والمشاركة في التقييم عند التكليف.
6. إبلاغ المشرفة والإدارة فوراً عند تكرار غياب أي طالبة أو وجود عائق يستلزم المتابعة.
7. الحفاظ التام على سرية بيانات الطالبات والتسجيلات والتقارير وعدم مشاركتها خارج نطاق العمل.

ثانياً: أحكام التكليف
- يبدأ سريان هذا التكليف من {{startDate}} وحتى {{endDate}}، ويجدد باتفاق الطرفين.
- في حال الاعتذار الطارئ عن الحلقة، تُبلَّغ المشرفة قبل الموعد بوقت كافٍ لتوفير البديل.
- يُعدّ هذا العقد ملزماً تنظيمياً فور اعتماده وتوقيعه إلكترونياً من الطرفين.

الإقرار والتعهد
أقرّ أنا الأستاذة {{staffName}} باطلاعي الكامل على جميع البنود والمهام المذكورة أعلاه في {{trackName}}، وأتعهد بأداء رسالة تعليم القرآن الكريم بأمانة وإتقان واحتساب.

حُرّر في تاريخ: {{signDate}}`
  },
  saqaa_teacher: {
    id: 'tpl-saqaa-teacher',
    key: 'saqaa_teacher',
    trackKey: 'saqaa',
    roleKey: 'teacher',
    title: 'عقد تكليف معلمة — مسار سقاء الغيم',
    updatedAt: '2026-12-01T00:00:00.000Z',
    body: `مقرأة غيث الغيم | مسار سقاء الغيم

تم الاتفاق بين إدارة مقرأة غيث الغيم، ممثلةً بـ: {{adminName}}، والطرف الثاني الأستاذة: {{staffName}}، للعمل بصفة معلمة حلقة في {{trackName}}، لمدة تبدأ من {{startDate}} وتنتهي في {{endDate}}، وذلك وفق البنود التالية:

أولاً: المهام والالتزامات
1. إدارة الجلسة الأسبوعية للتسميع في الموعد المعتمد للمجموعة، والاستماع للطالبات وتقويم التلاوة والحفظ والتجويد بدقة ورفق.
2. مراجعة إنجاز البطاقة اليومية (الحفظ الذاتي ٥ أيام) والتحقق من استمرار المراجعة التراكمية للطالبات.
3. رصد حالة حضور الجلسة الأسبوعية ومقدار التسميع وعدد الأوجه والدرجة (من 10) وملاحظات التحسين في المنصة فور انتهاء الجلسة.
4. متابعة التحديات المستمرة وتحفيز الطالبات على الإنجاز المبكر والمحافظة على الورد اليومي.
5. إبلاغ المشرفة بأي طالبة يتكرر غيابها بدون عذر في البطاقة اليومية أو الجلسة الأسبوعية لمتابعتها تربوياً.
6. المحافظة على سرية بيانات الطالبات والتقارير وعدم مشاركتها خارج نطاق المقرأة.

ثانياً: أحكام التكليف
- يبدأ سريان هذا التكليف من {{startDate}} وحتى {{endDate}}، ويجدد باتفاق الطرفين.
- عند الحاجة للاعتذار عن جلسة أسبوعية، يُنسّق مع المشرفة مسبقاً بوقت كافٍ لترتيب البديل أو إعادة الجدولة.
- يُعدّ هذا العقد ملزماً تنظيمياً فور اعتماده وتوقيعه إلكترونياً من الطرفين.

الإقرار والتعهد
أقرّ أنا الأستاذة {{staffName}} باطلاعي الكامل على جميع البنود والمهام المذكورة أعلاه في {{trackName}}، وأتعهد بأداء رسالة تعليم القرآن الكريم بأمانة وإتقان واحتساب.

حُرّر في تاريخ: {{signDate}}`
  }
};

export const resolveTemplateKey = (
  trackKey: StaffContractTrackKey,
  roleKey: StaffContractRoleKey
): StaffContractTemplateKey => `${trackKey}_${roleKey}` as StaffContractTemplateKey;

export const getContractStorageKey = (
  staffId: string,
  trackKey: StaffContractTrackKey
): string => `${staffId}__${trackKey}`;

export const getTrackLabel = (trackKey: StaffContractTrackKey): string =>
  trackKey === 'saqaa' ? 'مسار سقاء الغيم' : 'مسار مشكاة الغيم';

export const getRoleLabel = (roleKey: StaffContractRoleKey): string =>
  roleKey === 'supervisor' ? 'مشرفة حلقات' : 'معلمة حلقة';

export const resolveContractRoleKey = (role?: string): StaffContractRoleKey =>
  role === 'supervisor' ? 'supervisor' : 'teacher';

export const resolveContractTrackKey = (
  selectedTrackObj: Track | null | undefined,
  user: User | null | undefined,
  circles: Circle[],
  tracks: Track[]
): StaffContractTrackKey => {
  if (selectedTrackObj) {
    if (isSaqaaTrack(selectedTrackObj)) return 'saqaa';
    if (isMishkatTrack(selectedTrackObj)) return 'mishkat';
  }
  const userCircleIds = new Set([...(user?.circleIds || []), ...(user?.assignedCircles || [])]);
  for (const c of circles) {
    if (!c || c.isArchived) continue;
    if (userCircleIds.has(c.id)) {
      const t = tracks.find(tr => tr.id === c.trackId);
      if (isSaqaaTrack(t)) return 'saqaa';
      if (isMishkatTrack(t)) return 'mishkat';
    }
  }
  const userTrackId = (user as { trackId?: string } | null)?.trackId;
  if (userTrackId) {
    const t = tracks.find(tr => tr.id === userTrackId);
    if (isSaqaaTrack(t)) return 'saqaa';
  }
  return 'mishkat';
};

export const getEffectiveTemplate = (
  templateKey: StaffContractTemplateKey,
  settings?: InstitutionSettings | null
): StaffContractTemplate => {
  const custom = settings?.staffContractTemplates?.[templateKey];
  const fallback = DEFAULT_CONTRACT_TEMPLATES[templateKey];
  if (!custom || !custom.body?.trim()) {
    return fallback;
  }
  return {
    ...fallback,
    ...custom,
    key: templateKey,
    trackKey: fallback.trackKey,
    roleKey: fallback.roleKey,
    title: custom.title?.trim() || fallback.title,
    body: custom.body
  };
};

export const renderContractBody = (
  templateBody: string,
  vars: {
    adminName: string;
    staffName: string;
    trackName: string;
    startDate: string;
    endDate: string;
    signDate: string;
  }
): string => {
  return (templateBody || '')
    .replace(/\{\{\s*adminName\s*\}\}/g, vars.adminName || DEFAULT_ADMIN_NAME)
    .replace(/\{\{\s*staffName\s*\}\}/g, vars.staffName || '—')
    .replace(/\{\{\s*trackName\s*\}\}/g, vars.trackName || 'مسار مشكاة الغيم')
    .replace(/\{\{\s*startDate\s*\}\}/g, vars.startDate || '—')
    .replace(/\{\{\s*endDate\s*\}\}/g, vars.endDate || '—')
    .replace(/\{\{\s*signDate\s*\}\}/g, vars.signDate || '—');
};

export const getStaffContractRecord = (
  staffId: string,
  trackKey: StaffContractTrackKey,
  settings?: InstitutionSettings | null
): StaffContractRecord | null => {
  const map = settings?.staffContracts;
  if (!map || !staffId) return null;
  const scopedKey = getContractStorageKey(staffId, trackKey);
  if (map[scopedKey]) return map[scopedKey];
  return null;
};

export const isStaffContractSigned = (
  contract?: StaffContractRecord | null
): boolean => {
  if (!contract) return false;
  return Boolean(
    contract.status === 'signed' ||
      (contract.staffSigned && contract.staffAcknowledged && contract.staffSignatureText?.trim())
  );
};

export const hasStaffContractAttachment = (
  contract?: StaffContractRecord | null
): boolean => {
  if (!contract) return false;
  return Boolean(contract.attachedFileDataUrl || contract.attachedFileRef || contract.attachedFileUrl);
};

export const isSafeAttachmentUrl = (url?: string): boolean => {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('data:application/pdf')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const formatContractWhatsAppUrl = (
  phone: string | undefined,
  text: string
): string => {
  const encoded = encodeURIComponent(text);
  if (!phone) return `https://wa.me/?text=${encoded}`;
  let digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) {
    digits = `966${digits.slice(1)}`;
  } else if (digits.startsWith('5') && digits.length === 9) {
    digits = `966${digits}`;
  }
  return digits.length >= 8
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
};

export const mergeStaffContractTemplatesMap = (
  ...maps: Array<Partial<Record<StaffContractTemplateKey, StaffContractTemplate>> | undefined>
): Partial<Record<StaffContractTemplateKey, StaffContractTemplate>> => {
  const result: Partial<Record<StaffContractTemplateKey, StaffContractTemplate>> = {};
  for (const map of maps) {
    if (!map || typeof map !== 'object') continue;
    for (const key of ALL_CONTRACT_TEMPLATE_KEYS) {
      const candidate = map[key];
      if (!candidate) continue;
      const existing = result[key];
      if (!existing) {
        result[key] = candidate;
      } else {
        const tNew = Date.parse(candidate.updatedAt || '') || 0;
        const tOld = Date.parse(existing.updatedAt || '') || 0;
        if (tNew >= tOld) {
          result[key] = candidate;
        }
      }
    }
  }
  return result;
};

export const mergeStaffContractsMap = (
  ...maps: Array<Record<string, StaffContractRecord> | undefined>
): Record<string, StaffContractRecord> => {
  const result: Record<string, StaffContractRecord> = {};
  for (const map of maps) {
    if (!map || typeof map !== 'object') continue;
    for (const [k, candidate] of Object.entries(map)) {
      if (!candidate) continue;
      const existing = result[k];
      if (!existing) {
        result[k] = candidate;
      } else {
        const tNew = Date.parse(candidate.updatedAt || '') || 0;
        const tOld = Date.parse(existing.updatedAt || '') || 0;
        if (tNew >= tOld) {
          result[k] = candidate;
        }
      }
    }
  }
  return result;
};

export const CONTRACT_TEMPLATES_LOCAL_KEY = 'ghaith_staff_contract_templates_v1';
export const STAFF_CONTRACTS_LOCAL_KEY = 'ghaith_staff_contracts_v1';

export const readLocalContractTemplates = (): Partial<Record<StaffContractTemplateKey, StaffContractTemplate>> => {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(CONTRACT_TEMPLATES_LOCAL_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const writeLocalContractTemplates = (
  templates: Partial<Record<StaffContractTemplateKey, StaffContractTemplate>>
): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(CONTRACT_TEMPLATES_LOCAL_KEY, JSON.stringify(templates));
  } catch {
    // ignore storage quota errors
  }
};

export const readLocalStaffContracts = (): Record<string, StaffContractRecord> => {
  try {
    if (typeof window === 'undefined') return {};
    const raw = localStorage.getItem(STAFF_CONTRACTS_LOCAL_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const writeLocalStaffContracts = (
  contracts: Record<string, StaffContractRecord>
): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STAFF_CONTRACTS_LOCAL_KEY, JSON.stringify(contracts));
  } catch {
    // ignore storage quota errors
  }
};

export const resolveAdminDisplayName = (settings?: InstitutionSettings | null): string => {
  const leader = (settings?.leaderName || '').trim();
  if (!leader) return DEFAULT_ADMIN_NAME;
  return leader.startsWith('أ.') || leader.startsWith('أستاذ') ? leader : `أ. ${leader}`;
};

export type ContractBlockKind = 'heading' | 'numbered' | 'bullet' | 'paragraph';

export interface ContractBlock {
  id: string;
  kind: ContractBlockKind;
  text: string;
}

export interface ContractSectionGroup {
  id: string;
  heading: ContractBlock | null;
  items: ContractBlock[];
  defaultItemKind: 'numbered' | 'bullet' | 'paragraph';
}

let contractBlockSeq = 0;

export const createContractBlockId = (): string => {
  contractBlockSeq += 1;
  return `blk-${Date.now().toString(36)}-${contractBlockSeq}`;
};

const NUMBERED_LINE_RE = /^(?:\d+|[٠-٩]+)\s*[.\-–—\)]\s*(.+)$/;
const BULLET_LINE_RE = /^[-•*▪–—]\s+(.+)$/;
const ORDINAL_HEADING_RE = /^(?:أولاً|اولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|سابعاً|ثامناً|تاسعاً|عاشراً)\s*[:：\-]?/;

const isContractHeadingLine = (line: string): boolean => {
  if (!line || line.length > 72) return false;
  if (/\{\{/.test(line)) return false;
  if (NUMBERED_LINE_RE.test(line) || BULLET_LINE_RE.test(line)) return false;
  if (ORDINAL_HEADING_RE.test(line)) return true;
  if (/^الإقرار(?:\s+والتعهد)?$/.test(line) || /^التعهد(?:\s+والإقرار)?$/.test(line)) return true;
  if (/^التمهيد\s*[:：]?$/.test(line) || /^ملاحظات(?:\s+عامة)?\s*[:：]?$/.test(line)) return true;
  if (line.includes('|') && !line.endsWith('.')) return true;
  if (line.startsWith('مقرأة ') && !line.endsWith('.') && !line.endsWith(':')) return true;
  if (/[:：]$/.test(line) && line.length <= 50) return true;
  return false;
};

export const parseContractBodyToBlocks = (body: string): ContractBlock[] => {
  const lines = (body || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: ContractBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    const numberedMatch = trimmed.match(NUMBERED_LINE_RE);
    if (numberedMatch) {
      blocks.push({
        id: `blk-init-${i}-${blocks.length}`,
        kind: 'numbered',
        text: numberedMatch[1].trim()
      });
      continue;
    }

    const bulletMatch = trimmed.match(BULLET_LINE_RE);
    if (bulletMatch) {
      blocks.push({
        id: `blk-init-${i}-${blocks.length}`,
        kind: 'bullet',
        text: bulletMatch[1].trim()
      });
      continue;
    }

    if (isContractHeadingLine(trimmed)) {
      blocks.push({
        id: `blk-init-${i}-${blocks.length}`,
        kind: 'heading',
        text: trimmed
      });
      continue;
    }

    blocks.push({
      id: `blk-init-${i}-${blocks.length}`,
      kind: 'paragraph',
      text: trimmed
    });
  }

  return blocks;
};

export const inferSectionDefaultItemKind = (
  heading: ContractBlock | null,
  items: ContractBlock[]
): 'numbered' | 'bullet' | 'paragraph' => {
  if (items.some(item => item.kind === 'numbered')) return 'numbered';
  if (items.some(item => item.kind === 'bullet')) return 'bullet';
  const headingText = heading?.text || '';
  if (headingText.includes('المهام') || headingText.includes('الالتزامات')) return 'numbered';
  if (headingText.includes('أحكام') || headingText.includes('ضوابط') || headingText.includes('شروط')) return 'bullet';
  return 'paragraph';
};

export const groupContractBlocksIntoSections = (
  blocks: ContractBlock[]
): ContractSectionGroup[] => {
  const groups: ContractSectionGroup[] = [];
  let current: ContractSectionGroup | null = null;

  for (const block of blocks) {
    if (block.kind === 'heading') {
      if (current) {
        current.defaultItemKind = inferSectionDefaultItemKind(current.heading, current.items);
        groups.push(current);
      }
      current = {
        id: `sec-${block.id}`,
        heading: block,
        items: [],
        defaultItemKind: 'bullet'
      };
    } else {
      if (!current) {
        current = {
          id: `sec-intro`,
          heading: null,
          items: [],
          defaultItemKind: 'paragraph'
        };
      }
      current.items.push(block);
    }
  }

  if (current) {
    current.defaultItemKind = inferSectionDefaultItemKind(current.heading, current.items);
    groups.push(current);
  }

  return groups;
};

export const serializeContractBlocks = (blocks: ContractBlock[]): string => {
  const chunks: string[] = [];
  let numberedCounter = 0;
  let prevKind: ContractBlockKind | null = null;

  for (const block of blocks) {
    const cleanText = block.text.trim();
    if (!cleanText) continue;

    if (block.kind === 'heading') {
      numberedCounter = 0;
      const prefix = prevKind === null ? '' : '\n\n';
      chunks.push(`${prefix}${cleanText}`);
    } else if (block.kind === 'numbered') {
      if (prevKind !== 'numbered') numberedCounter = 0;
      numberedCounter += 1;
      const prefix = prevKind === null ? '' : '\n';
      chunks.push(`${prefix}${numberedCounter}. ${cleanText}`);
    } else if (block.kind === 'bullet') {
      numberedCounter = 0;
      const prefix = prevKind === null ? '' : '\n';
      chunks.push(`${prefix}- ${cleanText}`);
    } else {
      numberedCounter = 0;
      const prefix = prevKind === null ? '' : prevKind === 'heading' ? '\n' : '\n\n';
      chunks.push(`${prefix}${cleanText}`);
    }

    prevKind = block.kind;
  }

  return chunks.join('');
};

const CONTRACT_ATTACHMENT_CACHE = new Map<string, string>();
const MAX_ATTACHMENT_DOC_BASE64_BYTES = 980 * 1024; // Safety margin under Firestore 1 MB document limit

export const stripUndefinedDeep = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== undefined)
      .map(item => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v === undefined) continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return value;
};

export const buildContractAttachmentDocId = (storageKey: string): string => {
  const safe = String(storageKey || 'contract')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return `contract_att_${safe}`;
};

export const saveContractAttachmentToCloud = async (params: {
  storageKey: string;
  staffId: string;
  trackKey: StaffContractTrackKey;
  fileName: string;
  fileType: string;
  dataUrl: string;
  attachedAt: string;
}): Promise<string> => {
  const { storageKey, staffId, trackKey, fileName, fileType, dataUrl, attachedAt } = params;
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw new Error('بيانات الملف المرفق فارغة');
  }
  if (dataUrl.length > MAX_ATTACHMENT_DOC_BASE64_BYTES) {
    throw new Error(
      'حجم الملف المرفق بعد الترميز يتجاوز الحد المسموح للحفظ المباشر في Firestore — يُرجى ضغطه أو استخدام خيار (رابط ملف).'
    );
  }
  const docId = buildContractAttachmentDocId(storageKey);
  const payload = stripUndefinedDeep({
    id: docId,
    type: 'staff_contract_attachment',
    staffId,
    trackKey,
    fileName: fileName || 'ملف عقد موقّع',
    fileType: fileType || 'application/octet-stream',
    dataUrl,
    attachedAt: attachedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    // Keeps payload compliant with institution_database/{docId} security rule without touching master_state
    users: []
  });

  await setDoc(doc(db, 'institution_database', docId), payload);
  CONTRACT_ATTACHMENT_CACHE.set(docId, dataUrl);
  return docId;
};

export const loadContractAttachmentFromCloud = async (
  refId: string
): Promise<{ dataUrl: string; fileName?: string; fileType?: string } | null> => {
  if (!refId) return null;
  const cached = CONTRACT_ATTACHMENT_CACHE.get(refId);
  if (cached) {
    return { dataUrl: cached };
  }
  const snap = await getDoc(doc(db, 'institution_database', refId));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, any>;
  if (typeof data?.dataUrl === 'string' && isSafeAttachmentUrl(data.dataUrl)) {
    CONTRACT_ATTACHMENT_CACHE.set(refId, data.dataUrl);
    return {
      dataUrl: data.dataUrl,
      fileName: typeof data.fileName === 'string' ? data.fileName : undefined,
      fileType: typeof data.fileType === 'string' ? data.fileType : undefined
    };
  }
  return null;
};

export const deleteContractAttachmentFromCloud = async (refId: string): Promise<void> => {
  if (!refId) return;
  CONTRACT_ATTACHMENT_CACHE.delete(refId);
  try {
    await deleteDoc(doc(db, 'institution_database', refId));
  } catch {
    // Best-effort cleanup; ignore if doc already removed
  }
};


