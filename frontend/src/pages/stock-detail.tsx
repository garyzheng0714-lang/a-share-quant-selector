import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { StockView } from "@/components/charts/stock-view";
import { useLocation, useNavigate, useParams } from "@/lib/spa-router";
import { useCandidates, useFactors } from "@/lib/hooks";

export function Component() {
  const { code = "" } = useParams<{ code: string }>();
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const { data: meta } = useFactors();
  const { hits: list } = useCandidates(params, params.get("date") || meta?.trade_date || "");
  const idx = list.findIndex((s) => s.code === code);
  const go = useNavigate();

  const jump = (to: number) => {
    if (!list[to]) return;
    const params = new URLSearchParams(search);
    params.delete("mark");
    params.set("stock", list[to].code);
    go(`/stock/${list[to].code}?${params}`, { replace: true });
  };

  return (
    <div className="space-y-5">
      {idx >= 0 && list.length > 1 && (
        <div className="grid grid-cols-[auto_minmax(0,180px)_auto] items-center justify-between gap-2 border-b border-border pb-3">
          <Button
            type="button"
            variant="secondary"
            size="compact"
            leadingIcon={ChevronLeft}
            disabled={idx === 0}
            onClick={() => jump(idx - 1)}
          >
            上一只
          </Button>

          <Select
            value={code}
            onValueChange={(v) => {
              const targetIdx = list.findIndex((s) => s.code === v);
              if (targetIdx >= 0) jump(targetIdx);
            }}
            size="compact"
          >
            <SelectTrigger aria-label="切换股票" className="w-full min-w-0 tabular-nums" placeholder="切换股票" />
            <SelectContent>
              {list.map((s, i) => (
                <SelectItem key={s.code} value={s.code} index={i}>
                  {`${i + 1}/${list.length} ${s.name}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="secondary"
            size="compact"
            trailingIcon={ChevronRight}
            disabled={idx === list.length - 1}
            onClick={() => jump(idx + 1)}
          >
            下一只
          </Button>
        </div>
      )}

      <StockView key={code} code={code} />
    </div>
  );
}
