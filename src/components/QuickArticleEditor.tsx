"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import type { Content, Role } from "@/domain/content";
import type { LinkTarget } from "./Markdown";
const Composer = dynamic(() => import("./ArticleComposer"), {
  ssr: false,
  loading: () => <span role="status">Открываем редактор…</span>,
});
export type Props = {
  articleId?: string;
  categoryId?: string;
  space?: Content["space"];
  categoryName?: string;
  role: Role;
  canPublish: boolean;
  targets: LinkTarget[];
  tags: { id: string; name: string }[];
  trigger?: string;
};
export function QuickArticleEditor(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className={"context-create " + (props.articleId ? "" : "primary")}
        onClick={() => setOpen(true)}
      >
        <ActionIcon name={props.articleId ? "edit" : "plus"} />
        {props.trigger ||
          (props.articleId ? "Редактировать" : "Создать статью")}
      </button>
      {open && <Composer {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
