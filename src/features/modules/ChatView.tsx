import { useEffect, useRef, useState } from "react";
import { demoActions, useDemoStore } from "../../demo/demoStore";
import type { ModuleViewProps } from "../../notch/tabs/registry";
import { Plus, Send, Sparkles, Trash2 } from "../../ui/icons";
import { RoundButton, ScrollArea } from "../../ui/primitives";

const SUGGESTIONS = [
  "What's the weather in Bandung?",
  "What are my open tasks?",
  "When is the next prayer time?",
  "Summarize my schedule today",
] as const;

export default function ChatView(_props: ModuleViewProps) {
  const { data } = useDemoStore();
  const [input, setInput] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const thread =
    data.chats.threads.find((t) => t.id === data.chats.activeThreadId) ??
    data.chats.threads[0];
  const messages = thread?.messages ?? [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, data.chats.pending]);

  const send = (text: string) => {
    const clean = text.trim();
    if (!clean || data.chats.pending) return;
    demoActions.sendChatMessage(clean);
    setInput("");
  };

  return (
    <div className="h-full flex flex-col gap-2 pt-2">
      {historyOpen ? (
        <div className="flex-1 min-h-0 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-notch-base">
            <span className="font-semibold text-notch-dim">
              Conversations ({data.chats.threads.length})
            </span>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="text-notch-sm font-semibold text-notch-blue"
            >
              Back to chat
            </button>
          </div>
          <ScrollArea className="flex-1 min-h-0 flex flex-col gap-1">
            {data.chats.threads.map((th) => (
              <div
                key={th.id}
                onClick={() => {
                  demoActions.switchChatThread(th.id);
                  setHistoryOpen(false);
                }}
                className={`group flex items-center justify-between px-3 py-2 rounded-notch-input cursor-pointer ${
                  th.id === thread?.id
                    ? "bg-notch-blue/16"
                    : "bg-notch-card hover:bg-notch-fg/10"
                }`}
              >
                <span className="text-notch-base font-semibold truncate">
                  {th.title}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    demoActions.deleteChatThread(th.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 size-6 rounded-notch-control grid place-items-center text-notch-dim hover:text-notch-red"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            ))}
          </ScrollArea>
        </div>
      ) : (
        <ScrollArea className="flex-1 min-h-0 flex flex-col gap-2 pr-1">
          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-center py-3">
              <div className="flex items-center gap-2 text-notch-lg font-semibold">
                <Sparkles className="size-4 text-notch-purple" />
                <span>Ask Tonznook Assistant</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 w-full max-w-[560px]">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="px-3 py-2 rounded-notch-input bg-notch-card hover:bg-notch-fg/10 text-left text-notch-sm text-notch-dim hover:text-notch-text truncate transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`bidi-plain max-w-[82%] px-3 py-1.5 rounded-notch-card text-notch-base leading-snug select-text ${
                    m.role === "user"
                      ? "bg-notch-blue text-white rounded-br-notch-micro"
                      : "bg-notch-card rounded-bl-notch-micro"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}

          {data.chats.pending && (
            <div className="flex justify-start">
              <div className="px-3 py-2 rounded-notch-card rounded-bl-notch-micro bg-notch-card flex gap-1">
                <i className="size-1.5 rounded-full bg-notch-dim anim-think-dot" />
                <i
                  className="size-1.5 rounded-full bg-notch-dim anim-think-dot"
                  style={{ animationDelay: "0.15s" }}
                />
                <i
                  className="size-1.5 rounded-full bg-notch-dim anim-think-dot"
                  style={{ animationDelay: "0.3s" }}
                />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </ScrollArea>
      )}

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-end gap-2 flex-none"
      >
        <div className="flex flex-col gap-1">
          <RoundButton
            size="sm"
            onClick={() => {
              demoActions.newChatThread();
              setHistoryOpen(false);
            }}
            title="New conversation"
          >
            <Plus className="size-3" />
          </RoundButton>
          <RoundButton
            size="sm"
            active={historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
            title="History"
          >
            <Sparkles className="size-3" />
          </RoundButton>
        </div>

        <div className="flex-1 min-w-0 rounded-notch-card bg-notch-card border border-transparent focus-within:border-notch-blue/70 px-3 py-1.5">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Ask anything about your day…"
            className="bidi-plain w-full bg-transparent resize-none outline-none text-notch-base leading-snug placeholder:text-notch-dim"
          />
          <div className="text-notch-micro text-notch-dim">
            Local demo assistant · Synced with 3D Buddy
          </div>
        </div>

        <RoundButton
          type="submit"
          disabled={!input.trim() || data.chats.pending}
          className="bg-notch-blue! text-white!"
        >
          <Send className="size-3.5" />
        </RoundButton>
      </form>
    </div>
  );
}
