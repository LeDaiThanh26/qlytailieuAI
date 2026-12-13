import { Suspense } from "react";
import { DriveView } from "@/components/drive/drive-view";

export default function DrivePage() {
  return (
    <Suspense>
      <DriveView />
    </Suspense>
  );
}
