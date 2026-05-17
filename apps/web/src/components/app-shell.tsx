import type { ReactNode } from "react";

interface AppShellProps {
  active: "chat" | "knowledge" | "tickets" | "evaluations";
  children: ReactNode;
  surface?: "dashboard" | "workspace";
}

const navItems = [
  { id: "chat", href: "/chat", label: "问答" },
  { id: "knowledge", href: "/knowledge", label: "知识库" },
  { id: "tickets", href: "/tickets", label: "工单" },
  { id: "evaluations", href: "/evaluations", label: "评测" }
] as const;

export function AppShell({ active, children, surface = "dashboard" }: AppShellProps) {
  return (
    <div className="app-shell">
      <aside className="app-sidebar" aria-label="主导航">
        <div>
          <p className="eyebrow">智能客服 RAG</p>
          <h1>控制台</h1>
        </div>
        <nav className="app-nav">
          {navItems.map((item) => (
            <a
              aria-current={item.id === active ? "page" : undefined}
              className={item.id === active ? "active" : undefined}
              href={item.href}
              key={item.id}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </aside>
      <main className={surface === "workspace" ? "workspace-page" : "dashboard-page"}>{children}</main>
    </div>
  );
}
