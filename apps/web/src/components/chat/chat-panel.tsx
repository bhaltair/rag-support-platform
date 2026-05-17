"use client";

import type { ChatStreamEvent, CitationDto, RetrievedChunk } from "@rag-support/shared";
import { FormEvent, useMemo, useRef, useState } from "react";
import { streamChat } from "../../lib/chat-stream";
import { CitationPanel } from "./citation-panel";

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
}

type StreamStatus = "idle" | "retrieving" | "answering" | "completed" | "error";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

export function ChatPanel() {
  const [conversationId] = useState(() => `conv_${createId()}`);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "可以开始提问产品支持相关问题。"
    }
  ]);
  const [draftAnswer, setDraftAnswer] = useState("");
  const [citations, setCitations] = useState<CitationDto[]>([]);
  const [retrievedChunks, setRetrievedChunks] = useState<RetrievedChunk[]>([]);
  const [status, setStatus] = useState<StreamStatus>("idle");
  const [streamError, setStreamError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<{ ticketId: string; summary: string } | undefined>();
  const abortRef = useRef<AbortController | null>(null);

  const isGenerating = status === "retrieving" || status === "answering";
  const statusLabel = useMemo(() => {
    if (status === "retrieving") return "正在检索知识库";
    if (status === "answering") return "正在生成回答";
    if (status === "completed") return "回答完成";
    if (status === "error") return "需要处理";
    return "就绪";
  }, [status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || isGenerating) {
      return;
    }

    await sendMessage(trimmed);
  }

  async function sendMessage(nextMessage: string) {
    // 前端只维护会话状态和 SSE 事件消费；RAG 检索、LLM 生成都在 API 侧完成。
    const controller = new AbortController();
    abortRef.current = controller;
    setMessage("");
    setDraftAnswer("");
    setCitations([]);
    setRetrievedChunks([]);
    setTicket(undefined);
    setStreamError(null);
    setStatus("retrieving");
    setMessages((current) => [
      ...current,
      { id: `user_${createId()}`, role: "user", content: nextMessage }
    ]);

    try {
      await streamChat({
        apiBaseUrl,
        conversationId,
        message: nextMessage,
        signal: controller.signal,
        onEvent: handleStreamEvent
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus("error");
        setStreamError(error instanceof Error ? error.message : "聊天流意外中断。");
      }
    } finally {
      abortRef.current = null;
      if (controller.signal.aborted) {
        setStatus("idle");
      }
    }
  }

  function handleStreamEvent(event: ChatStreamEvent) {
    // 后端按事件流返回：检索完成、回答增量、引用完成、工单创建都会映射到不同 UI 区域。
    if (event.type === "retrieval.started") {
      setStatus("retrieving");
      return;
    }

    if (event.type === "retrieval.completed") {
      setRetrievedChunks(event.payload.chunks);
      setStatus("answering");
      return;
    }

    if (event.type === "answer.delta") {
      setDraftAnswer((value) => value + event.payload.text);
      setStatus("answering");
      return;
    }

    if (event.type === "answer.completed") {
      setDraftAnswer("");
      setMessages((current) => [
        ...current,
        { id: `assistant_${createId()}`, role: "assistant", content: event.payload.answer }
      ]);
      setStatus("completed");
      return;
    }

    if (event.type === "citations.completed") {
      setCitations(event.payload.citations);
      return;
    }

    if (event.type === "ticket.created") {
      setTicket(event.payload);
      return;
    }

    if (event.type === "error") {
      setStreamError(event.payload.message);
      setStatus("error");
    }
  }

  function cancelGeneration() {
    abortRef.current?.abort();
    setDraftAnswer("");
    setStatus("idle");
  }

  return (
    <section className="chat-app">
      <section className="workspace-header" aria-label="智能客服 RAG 问答工作台">
        <div>
          <p className="eyebrow">智能客服 RAG 控制台</p>
          <h1>基于知识库的客服问答</h1>
        </div>
        <div className="status-strip" aria-live="polite">
          <span className={`status-dot ${status}`} />
          <span>{statusLabel}</span>
        </div>
      </section>

      <section className="chat-grid">
        <div className="conversation-panel">
          <div className="conversation-toolbar">
            <div>
              <p className="eyebrow">会话</p>
              <h2>回答</h2>
            </div>
            <span className="metric-pill">{conversationId}</span>
          </div>

          <div className="message-list" aria-live="polite">
            {messages.map((item) => (
              <article className={`message ${item.role}`} key={item.id}>
                <span>{formatRole(item.role)}</span>
                <p>{item.content}</p>
              </article>
            ))}

            {draftAnswer ? (
              <article className="message assistant streaming">
                <span>助手</span>
                <p>{draftAnswer}</p>
              </article>
            ) : null}

            {streamError ? (
              <article className="message system">
                <span>系统</span>
                <p>{streamError}</p>
              </article>
            ) : null}
          </div>

          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              aria-label="输入产品问题"
              disabled={isGenerating}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="输入一个产品问题"
              rows={3}
              value={message}
            />
            <div className="composer-actions">
              <button className="secondary-button" disabled={!isGenerating} onClick={cancelGeneration} type="button">
                停止
              </button>
              <button className="primary-button" disabled={!message.trim() || isGenerating} type="submit">
                发送
              </button>
            </div>
          </form>
        </div>

        <CitationPanel citations={citations} retrievedChunks={retrievedChunks} ticket={ticket} />
      </section>
    </section>
  );
}

function formatRole(role: ChatMessage["role"]): string {
  if (role === "user") return "用户";
  if (role === "assistant") return "助手";
  return "系统";
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return Math.random().toString(36).slice(2);
}
