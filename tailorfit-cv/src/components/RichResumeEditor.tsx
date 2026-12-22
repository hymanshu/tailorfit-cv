import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Underline,
  Undo2,
} from 'lucide-react';
import {
  countWords,
  richHtmlToPlainText,
  sanitizeRichHtml,
} from '../utils/export';

interface RichResumeEditorProps {
  initialHtml: string;
  onChange: (html: string, plainText: string) => void;
  onResetFromStructured: () => void;
}

interface FormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  ul: boolean;
  ol: boolean;
  block: string;
}

const DEFAULT_FORMAT: FormatState = {
  bold: false,
  italic: false,
  underline: false,
  ul: false,
  ol: false,
  block: 'p',
};

export function RichResumeEditor({
  initialHtml,
  onChange,
  onResetFromStructured,
}: RichResumeEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const [format, setFormat] = useState<FormatState>(DEFAULT_FORMAT);
  const [wordCount, setWordCount] = useState<number>(() =>
    countWords(richHtmlToPlainText(initialHtml))
  );
  const [confirmingReset, setConfirmingReset] = useState(false);

  // Initialize editor HTML cleanly once when initialHtml is reset/switched
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const clean = sanitizeRichHtml(initialHtml);
    el.innerHTML = clean;
    setWordCount(countWords(richHtmlToPlainText(clean)));
  }, [initialHtml]);

  const flushChanges = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const cleanHtml = sanitizeRichHtml(el.innerHTML);
    const plainText = richHtmlToPlainText(cleanHtml);
    setWordCount(countWords(plainText));
    onChange(cleanHtml, plainText);
  }, [onChange]);

  const scheduleFlush = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      flushChanges();
      saveTimerRef.current = null;
    }, 280);
  }, [flushChanges]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const refreshFormatState = useCallback(() => {
    const el = editorRef.current;
    const selection = window.getSelection();
    if (!el || !selection || !selection.rangeCount) return;
    if (!el.contains(selection.anchorNode)) return;

    try {
      const rawBlock = String(document.queryCommandValue('formatBlock') || 'p')
        .replace(/[<>]/g, '')
        .toLowerCase();
      setFormat({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
        block: ['h1', 'h2', 'h3', 'p'].includes(rawBlock) ? rawBlock : 'p',
      });
    } catch {
      // Ignore queryCommandState errors in restricted contexts
    }
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => refreshFormatState();
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [refreshFormatState]);

  function runCommand(command: string, value?: string) {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, value);
    refreshFormatState();
    scheduleFlush();
  }

  function handleBlockChange(tag: string) {
    runCommand('formatBlock', `<${tag}>`);
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    const plainData = e.clipboardData.getData('text/plain');

    if (htmlData) {
      const sanitized = sanitizeRichHtml(htmlData);
      document.execCommand('insertHTML', false, sanitized);
    } else if (plainData) {
      document.execCommand('insertText', false, plainData);
    }
    scheduleFlush();
  }

  function toolbarButtonClass(active = false): string {
    return `inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded transition-colors shrink-0 ${
      active
        ? 'bg-accent-tint text-accent'
        : 'text-ink-muted hover:bg-subtle hover:text-ink'
    }`;
  }

  return (
    <div className="paper-sheet print-sheet rounded-lg overflow-hidden">
      {/* Formatting toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/70 px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Undo"
            aria-label="Undo"
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('undo');
            }}
            className={toolbarButtonClass()}
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Redo"
            aria-label="Redo"
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('redo');
            }}
            className={toolbarButtonClass()}
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line-strong" aria-hidden="true" />

          <select
            aria-label="Text style"
            value={format.block}
            onChange={(e) => handleBlockChange(e.target.value)}
            className="h-8 cursor-pointer rounded border border-line bg-surface px-2 text-xs font-medium text-ink focus:border-accent focus:outline-none"
          >
            <option value="p">Normal text</option>
            <option value="h1">Name (large)</option>
            <option value="h2">Section heading</option>
            <option value="h3">Role title</option>
          </select>

          <span className="mx-1 h-4 w-px bg-line-strong" aria-hidden="true" />

          <button
            type="button"
            title="Bold"
            aria-label="Bold"
            aria-pressed={format.bold}
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('bold');
            }}
            className={toolbarButtonClass(format.bold)}
          >
            <Bold className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Italic"
            aria-label="Italic"
            aria-pressed={format.italic}
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('italic');
            }}
            className={toolbarButtonClass(format.italic)}
          >
            <Italic className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Underline"
            aria-label="Underline"
            aria-pressed={format.underline}
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('underline');
            }}
            className={toolbarButtonClass(format.underline)}
          >
            <Underline className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line-strong" aria-hidden="true" />

          <button
            type="button"
            title="Bullet list"
            aria-label="Bullet list"
            aria-pressed={format.ul}
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('insertUnorderedList');
            }}
            className={toolbarButtonClass(format.ul)}
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Numbered list"
            aria-label="Numbered list"
            aria-pressed={format.ol}
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('insertOrderedList');
            }}
            className={toolbarButtonClass(format.ol)}
          >
            <ListOrdered className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Outdent"
            aria-label="Outdent"
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('outdent');
            }}
            className={toolbarButtonClass()}
          >
            <IndentDecrease className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Indent"
            aria-label="Indent"
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('indent');
            }}
            className={toolbarButtonClass()}
          >
            <IndentIncrease className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Clear formatting"
            aria-label="Clear formatting"
            onMouseDown={(e) => {
              e.preventDefault();
              runCommand('removeFormat');
            }}
            className={toolbarButtonClass()}
          >
            <RemoveFormatting className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-ink-soft">
          <span className="tabular-nums whitespace-nowrap">{wordCount} words</span>

          {confirmingReset ? (
            <div className="flex items-center gap-1.5">
              <span className="text-ink-muted whitespace-nowrap">Reset edits?</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmingReset(false);
                  onResetFromStructured();
                }}
                className="cursor-pointer font-medium text-gap hover:underline whitespace-nowrap"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="cursor-pointer text-ink-muted hover:text-ink whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Live editable document sheet */}
      <div className="p-7 sm:p-10 lg:p-12 print:p-0">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          role="textbox"
          aria-multiline="true"
          aria-label="Live resume editor"
          onInput={scheduleFlush}
          onBlur={flushChanges}
          onKeyUp={refreshFormatState}
          onMouseUp={refreshFormatState}
          onPaste={handlePaste}
          className="rich-editor"
        />
      </div>
    </div>
  );
}
