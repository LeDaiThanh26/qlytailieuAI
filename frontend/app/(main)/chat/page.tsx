import { Suspense } from "react";
import { ChatView } from "@/components/pages/chat-view";

export const metadata = { title: "Hỏi đáp AI – DocAI" };

export default function ChatPage() {
  return (
    <Suspense>
      <ChatView />
    </Suspense>
  );
}
