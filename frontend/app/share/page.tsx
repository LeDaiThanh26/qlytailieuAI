import { Suspense } from "react";
import { PublicShareView } from "@/components/pages/public-share-view";

export const metadata = { title: "Tài liệu được chia sẻ – DocAI" };

export default function SharePage() {
  return (
    <Suspense>
      <PublicShareView />
    </Suspense>
  );
}
