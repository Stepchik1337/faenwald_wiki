"use client";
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
  children,
  level = 2,
}: {
  children: ReactNode;
  level?: 2 | 3;
}) {
  const Tag = level === 3 ? "h3" : "h2";
  const id = headingId(plain(children));
  const [copied, setCopied] = useState(false);
  return (
    <Tag id={id}>
      <a href={"#" + id}>{children}</a>
      <button
        className="copy-section"
        aria-label="Скопировать ссылку на подраздел"
        onClick={async () => {
          const url = new URL(location.href);
          url.hash = id;
          await navigator.clipboard.writeText(url.href);
          setCopied(true);
        }}
      >
        {copied ? "✓" : "#"}
      </button>
    </Tag>
  );
}
export function Markdown({
  source,
  targets = [],
}: {
  source: string;
  targets?: LinkTarget[];
}) {
  const tokens = wikiTokens(source);
  const prepared = mapWikiLinks(source, (raw) => {
    const token = tokens.find((t) => t.raw === raw)!;
    return `[${token.label.replace(/[\[\]]/g, "")}](/wiki/${encodeURIComponent(token.target)}${token.section ? "#" + token.section : ""})`;
  });
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a({ href, children }) {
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
          h1({ children }) {
            return <SectionHeading>{children}</SectionHeading>;
          },
          h2({ children }) {
            return <SectionHeading>{children}</SectionHeading>;
          },
          h3({ children }) {
            return <SectionHeading level={3}>{children}</SectionHeading>;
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
