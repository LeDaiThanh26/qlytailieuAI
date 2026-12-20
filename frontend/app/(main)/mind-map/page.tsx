import { Suspense } from "react";
import { MindMapView } from "@/components/pages/mind-map-view";
import { Loading } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <MindMapView />
    </Suspense>
  );
}
