import { AppShell } from "../../src/components/app-shell";
import { ChatPanel } from "../../src/components/chat/chat-panel";

export default function ChatPage() {
  return (
    <AppShell active="chat" surface="workspace">
      <ChatPanel />
    </AppShell>
  );
}
