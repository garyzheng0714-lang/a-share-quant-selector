"use client";

// Settings: Base UI, rounded, default size, IconMCP icons, system theme, blue accent.
// Wrap the root layout's children in <FluidRoot>, inside your theme provider.

import { fluidIcons } from "@/components/icons";
import { FluidProvider } from "@/lib/fluid-provider";

// 参考：Fluid 组件里的图标位换成 IconMCP，照 Fluid 文档 Icon sets 的做法（把整套图标表交给 FluidProvider 的 icons）
export function FluidRoot({ children }: { children: React.ReactNode }) {
  return (
    <FluidProvider shape="rounded" size="default" icons={fluidIcons}>
      {children}
    </FluidProvider>
  );
}
