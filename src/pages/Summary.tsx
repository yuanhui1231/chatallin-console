import { ConsoleMetricCard, InfoTip } from "../components/ui";

export function Summary({ title, value, note, detail }: { title: string; value: string; note: string; detail?: string }) {
  return (
    <ConsoleMetricCard title={title} info={<InfoTip label={`关于${title}的更多信息`}>{note}</InfoTip>} className="!min-h-28">
      {detail && <span className="text-[13px] leading-5 text-secondary">{detail}</span>}
      <strong className="mt-auto text-[22px] leading-7 font-medium tracking-tight tabular-nums [overflow-wrap:anywhere]">
        {value}
      </strong>
    </ConsoleMetricCard>
  );
}
