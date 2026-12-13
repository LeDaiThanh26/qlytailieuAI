import { Suspense } from "react";
import { SearchView } from "@/components/pages/search-view";

export const metadata = { title: "Tìm kiếm – DocAI" };

export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
