"use client";
import { ink, outline } from "@/domain/rich-text";
import { ArticleImage } from "./ArticleImage";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { headingId, wikiTokens, mapWikiLinks } from "@/domain/content";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
export type LinkTarget = {
  id: string;
  title: string;
  description: string;
  url: string;
};
function WikiLink({
  target,
  section,
  label,
}: {
  target: LinkTarget;
  section: string;
  label: ReactNode;
}) {
  const id = useId();
  return (
    <span className="wiki-wrap">
      <Link
        aria-describedby={id}
        href={target.url + (section ? "#" + section : "")}
      >
        {label}
      </Link>
      <span id={id} role="tooltip" className="preview">
        <strong>{target.title}</strong>
        <br />
        {target.description}
        <small className="work-only">{target.id}</small>
      </span>
    </span>
  );
}
function plain(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plain).join("");
  if (node && typeof node === "object" && "props" in node)
    return plain((node.props as { children: ReactNode }).children);
  return "";
}
function SectionHeading({
  id,
  children,
  level = 2,
}: {
  children: ReactNode;
  id: string;
  level?: 2 | 3;
}) {
  const Tag = level === 3 ? "h3" : "h2";

  const [copied, setCopied] = useState(false);
  return (
    <Tag id={id}>
      <a href={"#" + id}>{children}</a>
      <button
        type="button"
        className="copy-section"
        aria-label="Скопировать ссылку на подраздел"
        onClick={async () => {
          const url = new URL(location.href);
          url.hash = id;
          await navigator.clipboard.writeText(url.href);
          setCopied(true);
        }}
      >
        {copied ? (
          "✓"
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M10 14l4-4M7 11l-2 2a4 4 0 0 0 6 6l3-3M17 13l2-2a4 4 0 0 0-6-6l-3 3" />
          </svg>
        )}
      </button>
    </Tag>
  );
}
export function Markdown({
  headings,
  contents = false,
  source,
  targets = [],
}: {
  headings?: ReturnType<typeof outline>;
  contents?: boolean;
  source: string;
  targets?: LinkTarget[];
}) {
  const scope = useId();
  const sections =
    headings ?? outline(source, contents ? "doc-" + scope + "-" : "");
  const tokens = new Map(wikiTokens(source).map((token) => [token.raw, token]));
  const prepared = mapWikiLinks(source, (raw) => {
    const token = tokens.get(raw)!;
    return `[${token.label.replace(/[\[\]]/g, "")}](/wiki/${encodeURIComponent(token.target)}${token.section ? "#" + token.section : ""})`;
  });
  return (
    <div className="prose">
      {contents && sections.length > 0 && (
        <details className="doc-toc" open>
          <summary>Оглавление</summary>
          <nav aria-label="Оглавление документа">
            {sections.map((section) => (
              <a
                key={section.id}
                style={{ paddingInlineStart: (section.level - 1) * 14 }}
                href={"#" + section.id}
              >
                {section.label}
              </a>
            ))}
          </nav>
        </details>
      )}
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a({ href, children }) {
            const style = ink(href || "");
            if (style)
              return (
                <span
                  data-script={style.font}
                  style={{
                    color:
                      style.color === "auto" ? undefined : "#" + style.color,
                  }}
                >
                  {children}
                </span>
              );
            if (href?.startsWith("/wiki/")) {
              const [id, section = ""] = href.slice(6).split("#");
              const target = targets.find(
                (t) =>
                  t.id === decodeURIComponent(id) ||
                  t.title === decodeURIComponent(id),
              );
              return target ? (
                <WikiLink target={target} section={section} label={children} />
              ) : (
                <span
                  className="broken-link"
                  title="Статья отсутствует или недоступна"
                >
                  {children}
                </span>
              );
            }
            return (
              <a href={href} rel="noopener noreferrer">
                {children}
              </a>
            );
          },
          h1({ children, node }) {
            return (
              <SectionHeading
                id={
                  sections.find((s) => s.line === node?.position?.start.line)
                    ?.id || headingId(plain(children))
                }
              >
                {children}
              </SectionHeading>
            );
          },
          h2({ children, node }) {
            return (
              <SectionHeading
                id={
                  sections.find((s) => s.line === node?.position?.start.line)
                    ?.id || headingId(plain(children))
                }
              >
                {children}
              </SectionHeading>
            );
          },
          h3({ children, node }) {
            return (
              <SectionHeading
                id={
                  sections.find((s) => s.line === node?.position?.start.line)
                    ?.id || headingId(plain(children))
                }
                level={3}
              >
                {children}
              </SectionHeading>
            );
          },
          img({ src, alt, title }) {
            return (
              <ArticleImage
                src={typeof src === "string" ? src : undefined}
                alt={alt || ""}
                title={title}
              />
            );
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
    </div>
  );
}
