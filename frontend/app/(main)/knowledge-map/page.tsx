import { Suspense } from "react";
import { KnowledgeMapView } from "@/components/pages/knowledge-map-view";
import { Loading } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <KnowledgeMapView />
    </Suspense>
  );
}
