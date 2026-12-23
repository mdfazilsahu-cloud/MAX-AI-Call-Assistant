import { useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, Globe } from 'lucide-react';
import type { ChatSource } from '../types/robot';

interface FormattedMessageProps {
  text: string;
  sources?: ChatSource[];
  isStreaming?: boolean;
}

type Block =
  | { type: 'code'; lang: string; content: string }
  | { type: 'text'; content: string };

function sanitizeHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function splitCodeBlocks(input: string): Block[] {
  const blocks: Block[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      const preceding = input.slice(lastIndex, match.index);
      if (preceding.trim()) {
        blocks.push({ type: 'text', content: preceding });
      }
    }
    blocks.push({
      type: 'code',
      lang: (match[1] || 'code').toLowerCase(),
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  const remaining = input.slice(lastIndex);
  if (remaining) {
    // Handle an unclosed fenced code block gracefully while streaming
    const openFenceMatch = remaining.match(/^([\s\S]*?)```([a-zA-Z0-9_-]*)\r?\n([\s\S]*)$/);
    if (openFenceMatch) {
      if (openFenceMatch[1].trim()) {
        blocks.push({ type: 'text', content: openFenceMatch[1] });
      }
      blocks.push({
        type: 'code',
        lang: (openFenceMatch[2] || 'code').toLowerCase(),
        content: openFenceMatch[3],
      });
    } else if (remaining.trim()) {
      blocks.push({ type: 'text', content: remaining });
    }
  }

  return blocks.length > 0 ? blocks : [{ type: 'text', content: input }];
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[#0A0F24] border border-violet-400/25 font-mono text-[12px] text-violet-200"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const safeUrl = sanitizeHttpUrl(linkMatch[2]);
        if (safeUrl) {
          nodes.push(
            <a
              key={key}
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-300 hover:text-sky-200 underline underline-offset-2"
            >
              {linkMatch[1]}
            </a>,
          );
        } else {
          nodes.push(linkMatch[1]);
        }
      } else {
        nodes.push(token);
      }
    }

    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes;
}

function renderTextBlock(content: string, blockKey: string): ReactNode[] {
  const lines = content.split(/\r?\n/);
  const elements: ReactNode[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let listItems: string[] = [];

  const flushList = (idx: number) => {
    if (!listType || listItems.length === 0) return;
    if (listType === 'ul') {
      elements.push(
        <ul key={`${blockKey}-ul-${idx}`} className="list-disc pl-5 space-y-1 my-1.5">
          {listItems.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed">
              {renderInline(item, `${blockKey}-uli-${idx}-${itemIdx}`)}
            </li>
          ))}
        </ul>,
      );
    } else {
      elements.push(
        <ol key={`${blockKey}-ol-${idx}`} className="list-decimal pl-5 space-y-1 my-1.5">
          {listItems.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed">
              {renderInline(item, `${blockKey}-oli-${idx}-${itemIdx}`)}
            </li>
          ))}
        </ol>,
      );
    }
    listType = null;
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (listType && listType !== 'ul') flushList(idx);
      listType = 'ul';
      listItems.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (listType && listType !== 'ol') flushList(idx);
      listType = 'ol';
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(idx);

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      elements.push(
        <p key={`${blockKey}-h-${idx}`} className="font-semibold text-violet-200 mt-1.5 mb-0.5">
          {renderInline(headingMatch[2], `${blockKey}-hi-${idx}`)}
        </p>,
      );
      return;
    }

    elements.push(
      <p key={`${blockKey}-p-${idx}`} className="leading-relaxed break-words">
        {renderInline(rawLine, `${blockKey}-pi-${idx}`)}
      </p>,
    );
  });

  flushList(lines.length);
  return elements;
}

function CodeBlockCard({ lang, content }: { lang: string; content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="my-2 rounded-xl overflow-hidden border border-violet-400/25 bg-[#070B1A]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#0D132B] border-b border-violet-400/15">
        <span className="text-[11px] font-mono uppercase tracking-wider text-violet-300">
          {lang || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Copy code block"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed text-slate-100">
        <code>{content}</code>
      </pre>
    </div>
  );
}

export function FormattedMessage({
  text,
  sources,
  isStreaming = false,
}: FormattedMessageProps) {
  const blocks = splitCodeBlocks(text);
  const validSources = (sources || []).filter((s) => sanitizeHttpUrl(s.url) !== null);

  return (
    <div className="space-y-1.5 text-sm">
      {blocks.map((block, idx) =>
        block.type === 'code' ? (
          <CodeBlockCard key={`code-${idx}`} lang={block.lang} content={block.content} />
        ) : (
          <div key={`text-${idx}`} className="space-y-1">
            {renderTextBlock(block.content, `blk-${idx}`)}
          </div>
        ),
      )}

      {isStreaming && (
        <span
          className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-violet-400 animate-pulse rounded-sm"
          aria-hidden="true"
        />
      )}

      {validSources.length > 0 && (
        <div className="pt-2 mt-2 border-t border-violet-400/15 space-y-1">
          <div className="flex items-center gap-1 text-[11px] font-medium text-sky-300">
            <Globe className="w-3 h-3" />
            <span>Sources</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {validSources.slice(0, 5).map((source) => {
              const safeUrl = sanitizeHttpUrl(source.url)!;
              let host = safeUrl;
              try {
                host = new URL(safeUrl).hostname.replace(/^www\./, '');
              } catch {
                // keep safeUrl
              }
              return (
                <a
                  key={safeUrl}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={source.title || safeUrl}
                  className="inline-flex items-center gap-1 max-w-[220px] px-2 py-1 rounded-lg bg-[#0A0F24] hover:bg-[#1A234A] border border-sky-400/25 text-[11px] text-sky-200 transition-colors"
                >
                  <span className="truncate">{source.title || host}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-80" />
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
