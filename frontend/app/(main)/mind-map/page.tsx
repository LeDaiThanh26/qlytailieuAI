import { Suspense } from "react";
import { MindMapView } from "@/components/pages/mind-map-view";

export default function MindMapPage() {
  return (
    <Suspense fallback={null}>
      <MindMapView />
    </Suspense>
  );
}
