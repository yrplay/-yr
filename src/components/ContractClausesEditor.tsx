import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  CONTRACT_PLACEHOLDERS,
  ContractBlock,
  ContractBlockKind,
  createContractBlockId,
  groupContractBlocksIntoSections,
  parseContractBodyToBlocks,
  serializeContractBlocks
} from '../utils/staffContracts';

interface ContractClausesEditorProps {
  body: string;
  onChangeBody: (nextBody: string) => void;
  variant?: 'editor' | 'document';
  canEdit?: boolean;
  showPlaceholders?: boolean;
  resolveDisplayText?: (raw: string) => string;
  onFirstEditNotice?: () => void;
  privacyBlurClass?: string;
}

const PLACEHOLDER_TOKEN_RE = /(\{\{\s*[a-zA-Z]+\s*\}\})/g;

const renderTextWithPlaceholderBadges = (text: string) => {
  const parts = text.split(PLACEHOLDER_TOKEN_RE);
  return parts.map((part, idx) => {
    if (/^\{\{\s*[a-zA-Z]+\s*\}\}$/.test(part)) {
      return (
        <span
          key={idx}
          dir="ltr"
          className="inline-block mx-0.5 px-1.5 py-0.2 rounded-md bg-[#FBF1F3] border border-[#E8D5D8] text-[#8E5364] font-mono text-[11px] font-bold align-baseline"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

export const ContractClausesEditor: React.FC<ContractClausesEditorProps> = ({
  body,
  onChangeBody,
  variant = 'editor',
  canEdit = true,
  showPlaceholders = true,
  resolveDisplayText,
  onFirstEditNotice,
  privacyBlurClass = ''
}) => {
  const [blocks, setBlocks] = useState<ContractBlock[]>(() => parseContractBodyToBlocks(body));
  const lastEmittedRef = useRef<string>(body);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState<string>('');
  const [isNewDraft, setIsNewDraft] = useState<boolean>(false);
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<string | null>(null);

  // Add new section inline form
  const [addingSection, setAddingSection] = useState<boolean>(false);
  const [newSectionTitle, setNewSectionTitle] = useState<string>('');
  const [newSectionItemKind, setNewSectionItemKind] = useState<'numbered' | 'bullet' | 'paragraph'>('numbered');

  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  // Sync external body changes (e.g. template switch / reset to default / raw editor toggle)
  useEffect(() => {
    if (body === lastEmittedRef.current) return;
    lastEmittedRef.current = body;
    setBlocks(parseContractBodyToBlocks(body));
    setEditingId(null);
    setIsNewDraft(false);
    setConfirmDeleteSectionId(null);
  }, [body]);

  useEffect(() => {
    if (!editingId) return;
    const t = setTimeout(() => {
      if (editTextareaRef.current) {
        editTextareaRef.current.focus();
        const len = editTextareaRef.current.value.length;
        editTextareaRef.current.setSelectionRange(len, len);
      } else if (editInputRef.current) {
        editInputRef.current.focus();
        const len = editInputRef.current.value.length;
        editInputRef.current.setSelectionRange(len, len);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [editingId]);

  const commitBlocks = (nextBlocks: ContractBlock[], notify = true) => {
    setBlocks(nextBlocks);
    const serialized = serializeContractBlocks(nextBlocks);
    lastEmittedRef.current = serialized;
    onChangeBody(serialized);
    if (notify && onFirstEditNotice) onFirstEditNotice();
  };

  const startEdit = (block: ContractBlock, createdNow = false) => {
    setEditingId(block.id);
    setDraftText(block.text);
    setIsNewDraft(createdNow);
    setConfirmDeleteSectionId(null);
  };

  const cancelEdit = () => {
    if (editingId && isNewDraft) {
      // Remove unsaved placeholder item without emitting an edit notice
      const filtered = blocks.filter(b => b.id !== editingId);
      setBlocks(filtered);
    }
    setEditingId(null);
    setDraftText('');
    setIsNewDraft(false);
  };

  const saveEdit = () => {
    if (!editingId) return;
    const clean = draftText.trim();
    if (!clean) {
      if (isNewDraft) {
        setBlocks(prev => prev.filter(b => b.id !== editingId));
      }
      setEditingId(null);
      setDraftText('');
      setIsNewDraft(false);
      return;
    }
    const next = blocks.map(b => (b.id === editingId ? { ...b, text: clean } : b));
    commitBlocks(next);
    setEditingId(null);
    setDraftText('');
    setIsNewDraft(false);
  };

  const handleDeleteBlock = (blockId: string) => {
    const next = blocks.filter(b => b.id !== blockId);
    if (editingId === blockId) {
      setEditingId(null);
      setDraftText('');
      setIsNewDraft(false);
    }
    commitBlocks(next);
  };

  const handleDeleteSection = (headingId: string, itemIds: string[]) => {
    const removeSet = new Set([headingId, ...itemIds]);
    const next = blocks.filter(b => !removeSet.has(b.id));
    setConfirmDeleteSectionId(null);
    if (editingId && removeSet.has(editingId)) {
      setEditingId(null);
      setDraftText('');
      setIsNewDraft(false);
    }
    commitBlocks(next);
  };

  const handleAddItemToSection = (
    sectionHeadingId: string | null,
    lastItemId: string | null,
    itemKind: 'numbered' | 'bullet' | 'paragraph'
  ) => {
    const newBlock: ContractBlock = {
      id: createContractBlockId(),
      kind: itemKind,
      text: ''
    };
    const next = [...blocks];
    let insertIndex = next.length;
    if (lastItemId) {
      const idx = next.findIndex(b => b.id === lastItemId);
      if (idx >= 0) insertIndex = idx + 1;
    } else if (sectionHeadingId) {
      const idx = next.findIndex(b => b.id === sectionHeadingId);
      if (idx >= 0) insertIndex = idx + 1;
    } else {
      const firstHeadingIdx = next.findIndex(b => b.kind === 'heading');
      insertIndex = firstHeadingIdx >= 0 ? firstHeadingIdx : next.length;
    }
    next.splice(insertIndex, 0, newBlock);
    setBlocks(next);
    startEdit(newBlock, true);
  };

  const handleAddNewSection = () => {
    const cleanTitle = newSectionTitle.trim();
    if (!cleanTitle) return;
    const headingBlock: ContractBlock = {
      id: createContractBlockId(),
      kind: 'heading',
      text: cleanTitle
    };
    const firstItem: ContractBlock = {
      id: createContractBlockId(),
      kind: newSectionItemKind,
      text: ''
    };
    const next = [...blocks, headingBlock, firstItem];
    setBlocks(next);
    setAddingSection(false);
    setNewSectionTitle('');
    startEdit(firstItem, true);
  };

  const handleInsertPlaceholderInDraft = (token: string) => {
    const el = editTextareaRef.current || editInputRef.current;
    if (!el) {
      setDraftText(prev => `${prev}${prev.endsWith(' ') ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? draftText.length;
    const end = el.selectionEnd ?? draftText.length;
    const updated = `${draftText.slice(0, start)}${token}${draftText.slice(end)}`;
    setDraftText(updated);
    setTimeout(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const sections = groupContractBlocksIntoSections(blocks);
  const isDocMode = variant === 'document';

  const getDisplayContent = (raw: string) => {
    if (resolveDisplayText) {
      return <span className={privacyBlurClass}>{resolveDisplayText(raw)}</span>;
    }
    return renderTextWithPlaceholderBadges(raw);
  };

  const renderInlineActionButtons = (
    onEdit: () => void,
    onDelete: () => void,
    editTitle: string,
    deleteTitle: string
  ) => (
    <div
      data-export-ignore="true"
      className="no-print flex items-center gap-1 shrink-0"
    >
      <button
        type="button"
        onClick={onEdit}
        title={editTitle}
        aria-label={editTitle}
        className="w-7 h-7 rounded-lg bg-white hover:bg-[#FBF1F3] border border-[#E8DFD8] hover:border-[#8E5364]/40 text-[#7B3F30] hover:text-[#8E5364] flex items-center justify-center transition cursor-pointer"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        title={deleteTitle}
        aria-label={deleteTitle}
        className="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 border border-[#E8DFD8] hover:border-rose-300 text-stone-500 hover:text-rose-600 flex items-center justify-center transition cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const renderItemEditor = (kind: ContractBlockKind) => (
    <div
      data-export-ignore="true"
      className="no-print w-full space-y-2 p-2.5 rounded-xl bg-[#FAF6F2] border border-[#8E5364]/40"
    >
      {kind === 'heading' ? (
        <input
          ref={editInputRef}
          type="text"
          value={draftText}
          onChange={e => setDraftText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              saveEdit();
            } else if (e.key === 'Escape') {
              cancelEdit();
            }
          }}
          placeholder="عنوان القسم..."
          className="w-full px-3 py-2 rounded-lg border border-[#DFCEBF] bg-white text-xs sm:text-sm font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
        />
      ) : (
        <textarea
          ref={editTextareaRef}
          rows={kind === 'paragraph' ? 3 : 2}
          value={draftText}
          onChange={e => setDraftText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') cancelEdit();
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              saveEdit();
            }
          }}
          placeholder="اكتبي نص البند أو القاعدة هنا..."
          className="w-full px-3 py-2 rounded-lg border border-[#DFCEBF] bg-white text-xs sm:text-[13px] text-stone-800 leading-7 focus:outline-none focus:ring-2 focus:ring-[#8E5364] resize-y"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {showPlaceholders && kind !== 'heading' ? (
          <div className="flex flex-wrap items-center gap-1">
            {CONTRACT_PLACEHOLDERS.map(ph => (
              <button
                key={ph.token}
                type="button"
                onClick={() => handleInsertPlaceholderInDraft(ph.token)}
                className="px-2 py-0.5 rounded-md bg-white hover:bg-[#EFE3DA] border border-[#E2D5CC] text-[10px] font-semibold text-[#7B3F30] transition cursor-pointer whitespace-nowrap"
                title={`إدراج ${ph.token}`}
              >
                + {ph.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[10px] text-stone-400">اضغطي حفظ لتثبيت التعديل</span>
        )}

        <div className="flex items-center gap-1.5 mr-auto">
          <button
            type="button"
            onClick={saveEdit}
            className="px-3 py-1.5 rounded-lg bg-[#2D5A43] hover:bg-[#234835] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <Check className="w-3.5 h-3.5" />
            <span>حفظ</span>
          </button>
          <button
            type="button"
            onClick={cancelEdit}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-stone-100 text-stone-600 border border-stone-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <X className="w-3.5 h-3.5" />
            <span>إلغاء</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={isDocMode ? 'space-y-4' : 'space-y-3'}>
      {sections.length === 0 && (
        <div className="p-5 rounded-2xl bg-[#FCFAF8] border border-dashed border-[#DFCEBF] text-center space-y-2">
          <p className="text-xs text-stone-500">لا توجد بنود حالياً داخل هذا العقد.</p>
          {canEdit && (
            <button
              type="button"
              onClick={() => handleAddItemToSection(null, null, 'numbered')}
              className="px-3.5 py-1.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة بند</span>
            </button>
          )}
        </div>
      )}

      {sections.map(section => {
        const heading = section.heading;
        const headingId = heading?.id ?? null;
        const isConfirmingSectionDelete = Boolean(heading && confirmDeleteSectionId === heading.id);
        let sectionNumber = 0;

        return (
          <div
            key={section.id}
            className={
              isDocMode
                ? 'space-y-2'
                : 'rounded-2xl border border-[#E8DFD8] bg-[#FCFAF8] overflow-hidden'
            }
          >
            {/* Section Heading */}
            {heading && (
              <div
                className={
                  isDocMode
                    ? 'pt-2 pb-1'
                    : 'px-4 py-2.5 bg-[#FAF4EE] border-b border-[#E8DFD8]'
                }
              >
                {editingId === heading.id ? (
                  renderItemEditor('heading')
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={
                        isDocMode
                          ? 'font-bold text-[#7B3F30] text-[13px] sm:text-sm font-quran'
                          : 'font-bold text-[#7B3F30] text-xs sm:text-sm'
                      }
                    >
                      {getDisplayContent(heading.text)}
                    </div>

                    {canEdit && (
                      isConfirmingSectionDelete ? (
                        <div
                          data-export-ignore="true"
                          className="no-print flex items-center gap-1.5 shrink-0"
                        >
                          <span className="text-[10px] font-bold text-rose-700">حذف القسم وبنوده؟</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteSection(heading.id, section.items.map(i => i.id))}
                            className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                          >
                            حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSectionId(null)}
                            className="px-2 py-1 rounded-md bg-white hover:bg-stone-100 text-stone-600 border border-stone-200 text-[10px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        renderInlineActionButtons(
                          () => startEdit(heading),
                          () => {
                            if (section.items.length === 0) {
                              handleDeleteSection(heading.id, []);
                            } else {
                              setConfirmDeleteSectionId(heading.id);
                            }
                          },
                          'تعديل عنوان القسم',
                          'حذف القسم'
                        )
                      )
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Section Items */}
            <div className={isDocMode ? 'space-y-1.5' : 'divide-y divide-[#EFE8E2] bg-white'}>
              {section.items.map(item => {
                if (item.kind === 'numbered') {
                  sectionNumber += 1;
                } else {
                  sectionNumber = 0;
                }
                const displayNumber = sectionNumber;
                const isEditingItem = editingId === item.id;

                return (
                  <div
                    key={item.id}
                    className={
                      isDocMode
                        ? 'group rounded-xl px-1.5 py-1 hover:bg-[#FAF4EE]/80 transition-colors'
                        : 'px-4 py-2.5 hover:bg-[#FCFAF8] transition-colors'
                    }
                  >
                    {isEditingItem ? (
                      renderItemEditor(item.kind)
                    ) : (
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {item.kind === 'numbered' && (
                            <span className="mt-0.5 w-6 h-6 rounded-lg bg-[#FBF1F3] border border-[#E8D5D8] text-[#8E5364] text-[11px] font-bold flex items-center justify-center shrink-0">
                              {displayNumber}
                            </span>
                          )}
                          {item.kind === 'bullet' && (
                            <span className="mt-2.5 w-2 h-2 rounded-full bg-[#9A5643] shrink-0" />
                          )}
                          <div
                            className={`text-xs sm:text-[13px] text-stone-800 leading-7 flex-1 min-w-0 ${
                              item.kind === 'paragraph' ? 'text-justify' : ''
                            }`}
                          >
                            {getDisplayContent(item.text)}
                          </div>
                        </div>

                        {canEdit &&
                          renderInlineActionButtons(
                            () => startEdit(item),
                            () => handleDeleteBlock(item.id),
                            'تعديل البند',
                            'حذف البند'
                          )}
                      </div>
                    )}
                  </div>
                );
              })}

              {canEdit && (
                <div
                  data-export-ignore="true"
                  className={
                    isDocMode
                      ? 'no-print pt-1 flex items-center gap-2'
                      : 'no-print px-4 py-2 bg-[#FCFAF8] flex flex-wrap items-center gap-2'
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      handleAddItemToSection(
                        headingId,
                        section.items.length > 0 ? section.items[section.items.length - 1].id : null,
                        section.defaultItemKind
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FBF1F3] border border-dashed border-[#DFCEBF] hover:border-[#8E5364]/60 text-[11px] font-bold text-[#8E5364] inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>إضافة بند</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Global Add New Section / Clause Controls */}
      {canEdit && (
        <div
          data-export-ignore="true"
          className="no-print pt-1"
        >
          {!addingSection ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAddingSection(true)}
                className="px-3.5 py-2 rounded-xl bg-[#FAF6F2] hover:bg-[#EFE3DA] border border-[#E2D5CC] text-xs font-bold text-[#7B3F30] inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة قسم جديد</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddItemToSection(null, blocks[blocks.length - 1]?.id ?? null, 'numbered')}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FBF1F3] border border-dashed border-[#DFCEBF] text-xs font-bold text-[#8E5364] inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بند</span>
              </button>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-[#FAF6F2] border border-[#DFCEBF] space-y-2.5">
              <div className="text-xs font-bold text-[#7B3F30]">إضافة قسم جديد داخل العقد</div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                <input
                  type="text"
                  value={newSectionTitle}
                  onChange={e => setNewSectionTitle(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddNewSection();
                    } else if (e.key === 'Escape') {
                      setAddingSection(false);
                    }
                  }}
                  placeholder="مثال: ثالثاً: ضوابط إضافية"
                  className="px-3 py-2 rounded-xl border border-[#DFCEBF] bg-white text-xs font-bold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
                />
                <select
                  value={newSectionItemKind}
                  onChange={e => setNewSectionItemKind(e.target.value as 'numbered' | 'bullet' | 'paragraph')}
                  className="px-3 py-2 rounded-xl border border-[#DFCEBF] bg-white text-xs font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-[#8E5364]"
                >
                  <option value="numbered">بنود مرقّمة (1، 2، 3)</option>
                  <option value="bullet">نقاط (•)</option>
                  <option value="paragraph">فقرة نصية</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddNewSection}
                  disabled={!newSectionTitle.trim()}
                  className="px-3.5 py-1.5 rounded-xl bg-[#8E5364] hover:bg-[#744251] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة القسم</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingSection(false);
                    setNewSectionTitle('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-stone-100 text-stone-600 border border-stone-200 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
