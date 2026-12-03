import { useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { ExternalLink, Github } from "../../ui/icons";
import { EmptyState, ScrollArea, Segmented } from "../../ui/primitives";

export default function GithubView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const [filter, setFilter] = useState<"all" | "review" | "mine">("all");

  const items = data.github.filter((pr) =>
    filter === "all" ? true : pr.kind === filter,
  );

  return (
    <div className="h-full flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between">
        <Segmented<"all" | "review" | "mine">
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: `All (${data.github.length})` },
            {
              id: "review",
              label: `Review (${data.github.filter((p) => p.kind === "review").length})`,
            },
            {
              id: "mine",
              label: `Mine (${data.github.filter((p) => p.kind === "mine").length})`,
            },
          ]}
        />
        <span className="text-notch-xs text-notch-dim">
          Demo PR feed
        </span>
      </div>

      <ScrollArea className="flex-1 min-h-0 flex flex-col gap-1 pr-1">
        {items.length === 0 ? (
          <EmptyState
            icon={<Github className="size-6" />}
            title="No pull requests"
          />
        ) : (
          items.map((pr) => (
            <button
              key={pr.id}
              type="button"
              onClick={() =>
                demoActions.showToast(
                  `PR #${pr.number}`,
                  pr.title,
                  "#30d158",
                )
              }
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-notch-input hover:bg-notch-faint text-left transition-colors"
            >
              <Github
                className={`size-4 flex-none ${
                  pr.draft ? "text-notch-dim" : "text-notch-green"
                }`}
              />
              <div className="flex-1 min-w-0">
                <div className="bidi-plain text-notch-base font-semibold truncate">
                  {pr.title}
                </div>
                <div className="text-notch-caption text-notch-dim truncate">
                  {pr.repo} #{pr.number} · by {pr.author}
                </div>
              </div>
              <span
                className={`px-1.5 py-0.5 rounded-notch-control text-notch-micro font-bold uppercase ${
                  pr.kind === "mine"
                    ? "bg-notch-blue/20 text-notch-blue"
                    : "bg-notch-orange/20 text-notch-orange"
                }`}
              >
                {pr.draft ? "Draft" : pr.kind === "mine" ? "Mine" : "Review"}
              </span>
              <ExternalLink className="size-3.5 text-notch-dim flex-none" />
            </button>
          ))
        )}
      </ScrollArea>
    </div>
  );
}
