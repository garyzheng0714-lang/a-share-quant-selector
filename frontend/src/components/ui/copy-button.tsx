import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { Check, Copy } from "@/components/icons";
import { spring } from "@/lib/springs";

interface CopyButtonProps {
  text: string;
  className?: string;
}

export function CopyButton({ text, className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), 2000);
      });
    },
    [text],
  );

  const label = copied ? "已复制" : "复制代码";

  return (
    <Tooltip content={label} side="top">
      <Button
        type="button"
        variant="ghost"
        size="icon-compact"
        className={className}
        aria-label={label}
        onClick={handleCopy}
      >
        <span className="relative grid size-3.5 place-items-center">
          <AnimatePresence mode="popLayout" initial={false}>
            {copied ? (
              <motion.span
                key="check"
                initial={{ opacity: 0, scale: 0.75, filter: "blur(2px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.75, filter: "blur(2px)" }}
                transition={spring.fast}
                className="col-start-1 row-start-1 flex items-center justify-center text-[var(--success)]"
              >
                <Check size={14} strokeWidth={1.75} />
              </motion.span>
            ) : (
              <motion.span
                key="copy"
                initial={{ opacity: 0, scale: 0.75, filter: "blur(2px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 0.75, filter: "blur(2px)" }}
                transition={spring.fast}
                className="col-start-1 row-start-1 flex items-center justify-center"
              >
                <Copy size={14} strokeWidth={1.5} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </Button>
    </Tooltip>
  );
}
