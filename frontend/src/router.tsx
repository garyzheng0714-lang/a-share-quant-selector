import { lazy, Suspense, useMemo } from "react";
import { RootLayout } from "@/components/layout/root-layout";
import { Navigate, RouteProvider, useLocation } from "@/lib/spa-router";
import { Skeleton } from "@/components/ui/skeleton";

const SelectPage = lazy(() => import("@/pages/select").then((module) => ({ default: module.Component })));
const StockDetailPage = lazy(() => import("@/pages/stock-detail").then((module) => ({ default: module.Component })));

function PageFallback() {
  return (
    <div className="space-y-4 py-6" aria-label="页面加载中" role="status">
      <Skeleton className="h-9 w-80 max-w-full" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_1fr]">
        <Skeleton className="h-[420px] w-full rounded-xl" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    </div>
  );
}

export function AppRouter() {
  const location = useLocation();
  const route = useMemo(() => {
    const stockMatch = location.pathname.match(/^\/stock\/([^/]+)\/?$/);
    if (stockMatch) return { element: <StockDetailPage />, params: { code: decodeURIComponent(stockMatch[1]) } };
    if (location.pathname === "/select") return { element: <SelectPage />, params: {} };
    return { element: <Navigate to="/select" replace />, params: {} };
  }, [location.pathname]);

  return (
    <RouteProvider
      params={route.params}
      outlet={<Suspense fallback={<PageFallback />}>{route.element}</Suspense>}
    >
      <RootLayout />
    </RouteProvider>
  );
}
