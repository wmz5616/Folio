"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { getAppleEmojiUrl } from "@/lib/apple-emoji-manifest";

export interface HiFiEmojiInputHandle {
  focus: () => void;
  insertEmoji: (emoji: string) => void;
}

interface HiFiEmojiInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSubmit?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  emojiSize?: number;
  className?: string;
  placeholderClassName?: string;
  ariaLabel?: string;
}

let cachedSegmenter: Intl.Segmenter | null = null;
function getSegmenter(): Intl.Segmenter | null {
  if (cachedSegmenter) return cachedSegmenter;
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    cachedSegmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
    return cachedSegmenter;
  }
  return null;
}

function createEmojiImgNode(emoji: string, size: number): HTMLImageElement | Text {
  const src = getAppleEmojiUrl(emoji);
  if (!src) return document.createTextNode(emoji);
  const img = document.createElement("img");
  img.src = src;
  img.alt = emoji;
  img.dataset.emoji = emoji;
  img.draggable = false;
  img.width = size;
  img.height = size;
  img.className = "inline-block align-[-0.2em] mx-[1px] select-none pointer-events-none";
  img.style.width = `${size}px`;
  img.style.height = `${size}px`;
  return img;
}

function buildFragmentFromText(text: string, emojiSize: number): DocumentFragment {
  const frag = document.createDocumentFragment();
  if (!text) return frag;
  const seg = getSegmenter();
  const units = seg
    ? Array.from(seg.segment(text), (s) => s.segment)
    : Array.from(text);

  let buf = "";
  for (const unit of units) {
    const cp = unit.codePointAt(0) ?? 0;
    if (cp >= 128 && getAppleEmojiUrl(unit)) {
      if (buf) {
        frag.appendChild(document.createTextNode(buf));
        buf = "";
      }
      frag.appendChild(createEmojiImgNode(unit, emojiSize));
    } else {
      buf += unit;
    }
  }
  if (buf) {
    frag.appendChild(document.createTextNode(buf));
  }
  return frag;
}

function extractPlainText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.nodeValue || "").replace(/\u200B/g, "");
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as HTMLElement;
    if (el.tagName === "IMG") {
      return el.dataset.emoji || el.getAttribute("alt") || "";
    }
    if (el.tagName === "BR") {
      return "";
    }
    let out = "";
    el.childNodes.forEach((child) => {
      out += extractPlainText(child);
    });
    return out;
  }
  return "";
}

function placeCaretAtEnd(el: HTMLElement) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

function hasRawEmojiInTextNodes(root: Node): boolean {
  const seg = getSegmenter();
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = child.nodeValue || "";
      const units = seg ? Array.from(seg.segment(txt), (s) => s.segment) : Array.from(txt);
      for (const u of units) {
        if ((u.codePointAt(0) ?? 0) >= 128 && getAppleEmojiUrl(u)) return true;
      }
    } else if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName !== "IMG") {
      if (hasRawEmojiInTextNodes(child)) return true;
    }
  }
  return false;
}

export const HiFiEmojiInput = forwardRef<HiFiEmojiInputHandle, HiFiEmojiInputProps>(
  function HiFiEmojiInput(
    {
      value,
      onChange,
      onSubmit,
      onFocus,
      onBlur,
      placeholder = "",
      emojiSize = 20,
      className = "",
      placeholderClassName = "",
      ariaLabel,
    },
    ref
  ) {
    const editorRef = useRef<HTMLDivElement>(null);
    const isComposingRef = useRef(false);
    const lastEmittedRef = useRef(value);

    // Sync external value changes (e.g., reset to "" on send, or external emoji append)
    useEffect(() => {
      const el = editorRef.current;
      if (!el) return;
      const currentDomText = extractPlainText(el);
      if (value !== currentDomText) {
        const wasFocused = document.activeElement === el;
        el.innerHTML = "";
        if (value) {
          el.appendChild(buildFragmentFromText(value, emojiSize));
        }
        if (wasFocused) {
          placeCaretAtEnd(el);
        }
      }
      lastEmittedRef.current = value;
    }, [value, emojiSize]);

    useImperativeHandle(ref, () => ({
      focus: () => {
        const el = editorRef.current;
        if (!el) return;
        el.focus();
        placeCaretAtEnd(el);
      },
      insertEmoji: (emoji: string) => {
        const el = editorRef.current;
        if (!el) return;
        el.focus();
        const node = createEmojiImgNode(emoji, emojiSize);
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(node);
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          el.appendChild(node);
          placeCaretAtEnd(el);
        }
        const nextText = extractPlainText(el);
        lastEmittedRef.current = nextText;
        onChange(nextText);
      },
    }));

    const syncFromDom = (upgradeRawEmojis: boolean) => {
      const el = editorRef.current;
      if (!el) return;
      const nextText = extractPlainText(el);
      if (upgradeRawEmojis && hasRawEmojiInTextNodes(el)) {
        el.innerHTML = "";
        if (nextText) {
          el.appendChild(buildFragmentFromText(nextText, emojiSize));
        }
        placeCaretAtEnd(el);
      }
      if (nextText !== lastEmittedRef.current) {
        lastEmittedRef.current = nextText;
        onChange(nextText);
      }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const el = editorRef.current;
      if (!el) return;
      const raw = (e.clipboardData.getData("text/plain") || "").replace(/\r?\n/g, " ");
      if (!raw) return;
      const frag = buildFragmentFromText(raw, emojiSize);
      const lastInserted = frag.lastChild;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        range.insertNode(frag);
        if (lastInserted) {
          range.setStartAfter(lastInserted);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } else {
        el.appendChild(frag);
        placeCaretAtEnd(el);
      }
      const nextText = extractPlainText(el);
      lastEmittedRef.current = nextText;
      onChange(nextText);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Enter" && !e.shiftKey && !isComposingRef.current) {
        e.preventDefault();
        onSubmit?.();
      }
    };

    return (
      <div className="relative flex-1 min-w-0 w-full flex items-center">
        {!value && placeholder && (
          <span
            aria-hidden="true"
            className={`pointer-events-none select-none absolute inset-y-0 left-0 right-0 flex items-center truncate text-[var(--ig-secondary-text)] ${placeholderClassName}`}
          >
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          role="textbox"
          aria-label={ariaLabel || placeholder}
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          onFocus={onFocus}
          onBlur={onBlur}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={() => {
            isComposingRef.current = false;
            syncFromDom(true);
          }}
          onInput={() => {
            if (isComposingRef.current) return;
            syncFromDom(true);
          }}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          className={`w-full min-w-0 outline-none whitespace-nowrap overflow-x-auto no-scrollbar ${className}`}
        />
      </div>
    );
  }
);
