import { useEffect, useLayoutEffect, useId, useRef, useState, type FormEvent } from "react";
import { Bot, LoaderCircle, Send, X } from "lucide-react";
import { askIbtikarChatbot } from "../../api/chatbot";
import { ChatMarkdown } from "./ChatMarkdown";
import './chat-motion.css';

type ChatRole = "user" | "assistant";

interface ChatBubble {
  id: string;
  role: ChatRole;
  content: string;
}

const WELCOME_MESSAGE =
  "مرحباً! أنا مساعد إبتكار. اسألني عن الفعاليات، البرامج، فرص التطوع، العضوية، أو عن تجمّع إبتكار.";

function nextId() {
  return crypto.randomUUID();
}

export function IbtikarChatWidget() {
  const [overFooter, setOverFooter] = useState(false);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatBubble[]>([
    { id: "welcome", role: "assistant", content: WELCOME_MESSAGE },
  ]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const widgetRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const restoreLauncherFocus = useRef(true);
  const motionSnapshot = useRef<{ opacity: string; transform: string } | null>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const resize = () => {
      const height = viewport?.height ?? window.innerHeight;
      const covered = Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0));
      widgetRef.current?.style.setProperty('--chat-viewport-height', `${height}px`);
      widgetRef.current?.style.setProperty('--chat-keyboard-offset', `${covered}px`);
    };
    resize();
    window.addEventListener('resize', resize);
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    return () => {
      window.removeEventListener('resize', resize);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
    };
  }, []);
  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!present || !field) return;
    const resize = () => {
      const limit = Math.max(60, Math.min(160, (window.visualViewport?.height ?? window.innerHeight) * .25));
      field.style.height = 'auto';
      field.style.maxHeight = `${limit}px`;
      const height = field.scrollHeight + 2;
      field.style.height = `${Math.max(40, Math.min(limit, height))}px`;
      field.style.overflowY = height > limit ? 'auto' : 'hidden';
    };
    resize();
    window.visualViewport?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    return () => {
      window.visualViewport?.removeEventListener('resize', resize);
      window.removeEventListener('resize', resize);
    };
  }, [input, present]);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!present || !panel) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const from = motionSnapshot.current || { opacity: '0', transform: 'translate3d(0,20px,0) scale(.94)' };
    const to = open ? { opacity: '1', transform: 'translate3d(0,0,0) scale(1)' } : { opacity: '0', transform: 'translate3d(0,12px,0) scale(.96)' };
    const animation = panel.animate([from, to], {
      duration: reduce ? 0 : open ? 280 : 160,
      easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both',
    });
    animation.onfinish = () => {
      if (!open) {
        setPresent(false);
        if (restoreLauncherFocus.current) launcherRef.current?.focus({ preventScroll: true });
      }
    };
    return () => {
      const style = getComputedStyle(panel);
      motionSnapshot.current = { opacity: style.opacity, transform: style.transform };
      animation.onfinish = null;
      animation.cancel();
    };
  }, [open, present]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const footer = document.querySelector('.site-footer');
      const launcher = launcherRef.current;
      if (!footer || !launcher) {
        setOverFooter(false);
        return;
      }
      const f = footer.getBoundingClientRect();
      const b = launcher.getBoundingClientRect();
      setOverFooter(b.bottom > f.top && b.top < f.bottom && b.right > f.left && b.left < f.right);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    // Capture also covers the dashboard's independently scrolling content.
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        restoreLauncherFocus.current = true;
        setOpen(false);
        launcherRef.current?.focus({ preventScroll: true });
      }
    };
    const outside = (event: PointerEvent) => {
      if (event.button !== 0 || event.composedPath().includes(widgetRef.current!)) return;
      // Keep the draft in state, dismiss the mobile keyboard, and let the
      // outside control retain focus instead of moving it back to the robot.
      restoreLauncherFocus.current = false;
      inputRef.current?.blur();
      setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener('pointerdown', outside, { capture: true, passive: true });
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const node = listRef.current;
    if (node) {
      node.scrollTop = node.scrollHeight;
    }
    if (matchMedia('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true });
  }, [open, messages, pending]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (!question || pending) {
      return;
    }

    setInput("");
    setError(null);
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: "user", content: question },
    ]);
    setPending(true);

    try {
      const result = await askIbtikarChatbot(question);
      const reply = result.reply?.trim() || "لم أتمكن من توليد إجابة.";
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "assistant", content: reply },
      ]);
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : "تعذّر الاتصال بمساعد إبتكار. حاول مرة أخرى.";
      setError(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div ref={widgetRef} data-chat-open={open} className="ibtikar-chat-widget pointer-events-none fixed bottom-4 end-4 z-80 flex flex-col items-end gap-3">
      {present ? (
        <section
          ref={panelRef}
          data-state={open ? 'open' : 'closing'}
          id={panelId}
          role="dialog"
          aria-label="مساعد إبتكار"
          className="ibtikar-chat-panel pointer-events-auto flex h-[min(36rem,calc(100dvh-5.5rem))] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-teal-900/10 bg-white shadow-2xl shadow-teal-950/20"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 bg-teal-700 px-4 py-3 text-white">
            <div className="chat-heading min-w-0 flex items-center gap-2.5">
              <span className="chat-header-bot" aria-hidden="true"><Bot size={23} strokeWidth={1.7} /></span>
              <div className="min-w-0">
              <p className="truncate text-sm font-bold">مساعد إبتكار</p>
              <p className="truncate text-xs text-teal-100">
                فعاليات · تطوع · عضوية · عن إبتكار
              </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex size-8 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
              aria-label="إغلاق المحادثة"
            >
              <X className="size-4" aria-hidden />
            </button>
          </header>

          <div
            ref={listRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 px-3 py-3"
          >
            {messages.map((message) => {
              const isUser = message.role === "user";
              return (
                <div
                  key={message.id}
                  className={`chat-message flex ${isUser ? "justify-start" : "justify-end"}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${
                      isUser
                        ? "rounded-br-md bg-teal-700 text-white whitespace-pre-wrap"
                        : "rounded-bl-md border border-slate-200 bg-white text-slate-800 shadow-sm"
                    }`}
                  >
                    {isUser ? (
                      message.content
                    ) : (
                      <ChatMarkdown content={message.content} />
                    )}
                  </div>
                </div>
              );
            })}
            {pending ? (
              <div className="flex justify-end">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                  جارٍ التفكير…
                </div>
              </div>
            ) : null}
          </div>

          <form
            onSubmit={handleSubmit}
            className="chat-composer shrink-0 border-t border-slate-200 bg-white p-3"
          >
            {error ? (
              <p className="mb-2 text-xs text-rose-600">{error}</p>
            ) : null}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void handleSubmit(event);
                  }
                }}
                rows={1}
                placeholder="اكتب سؤالك هنا…"
                className="min-h-10 max-h-40 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none ring-teal-600/30 placeholder:text-slate-400 focus:border-teal-600 focus:ring-2"
                disabled={pending}
              />
              <button
                type="submit"
                disabled={pending || !input.trim()}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="إرسال"
              >
                {pending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="size-4" aria-hidden />
                )}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <button
        ref={launcherRef}
        type="button"
        onClick={() => {
          if (!open) {
            restoreLauncherFocus.current = true;
            setPresent(true);
          }
          setOpen(value => !value);
        }}
        className="ibtikar-chat-launcher pointer-events-auto group inline-flex max-w-[calc(100vw-2rem)] cursor-pointer items-center gap-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700"
        aria-label={
          open ? "إغلاق المحادثة" : "هل تحتاج إلى مساعدة؟ افتح مساعد إبتكار"
        }
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
      >
        {!open && (
          <span className="rounded-xl rounded-ee-sm border border-[#c8d6ce] bg-[#fffdf5] px-3 py-2 text-xs text-[#183a33] shadow-sm transition-colors group-hover:bg-[#eef5e9]">
            هل تحتاج إلى مساعدة؟
          </span>
        )}
        <span className={`chat-launcher-face relative inline-flex size-14 shrink-0 items-center justify-center rounded-2xl border border-[#e8d7af] shadow-lg transition-colors ${overFooter ? 'bg-[#fff8e7] text-[#143c33] group-hover:bg-[#f0e5c9]' : 'bg-[#143c33] text-[#fff8e7] group-hover:bg-[#245b4c]'}`}>
          {open ? (
            <X className="size-6" aria-hidden />
          ) : (
            <Bot className="size-9" strokeWidth={1.7} aria-hidden />
          )}
          {!open && (
            <span
              className="absolute -top-1 -end-1 size-3 rounded-full border-2 border-[#fffdf5] bg-[#d9b66f]"
              aria-hidden
            />
          )}
        </span>
      </button>
    </div>
  );
}
