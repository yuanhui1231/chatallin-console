import type { ReactNode } from "react";
import { Table } from "./data";
import { cx } from "./utils";

type Column<T> = { label: string; cell: (row: T) => ReactNode; className?: string; headerClassName?: string };
type TableProps<T> = {
  label: string;
  rows: T[];
  rowKey: (row: T) => string;
  columns: Column<T>[];
  actions?: (row: T) => ReactNode;
  mobileDetails?: (row: T) => ReactNode;
  empty: ReactNode;
};

export function ConsoleTable<T>({ label, rows, rowKey, columns, actions, mobileDetails, empty }: TableProps<T>) {
  if (!rows.length)
    return (
      <div
        role="status"
        className="flex min-h-24 flex-wrap items-center justify-center gap-2 rounded-xl bg-[var(--console-card-fill)] p-4 text-center text-sm text-secondary"
      >
        {empty}
      </div>
    );
  return (
    <Table
      aria-label={label}
      role="table"
      className="!whitespace-normal [&_small]:!text-xs [&_small]:!leading-[17px] [&_td]:[overflow-wrap:anywhere] [&_.ds-status]:whitespace-nowrap [&_time]:whitespace-nowrap [&_tbody_tr:hover]:bg-[var(--fill-field)] max-console-table:block max-console-table:[&&_td]:!h-auto max-console-table:[&&_tbody_tr]:bg-none"
    >
      <thead role="rowgroup" className="max-console-table:sr-only">
        <tr role="row">
          {columns.map((c) => (
            <th role="columnheader" key={c.label} scope="col" className={cx("whitespace-nowrap", c.headerClassName)}>
              {c.label}
            </th>
          ))}
          {actions && (
            <th role="columnheader" scope="col" className="text-right">
              <span className="sr-only">操作</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-console-table:grid max-console-table:gap-3">
        {rows.map((row) => (
          <tr
            role="row"
            key={rowKey(row)}
            className="transition-colors duration-100 motion-reduce:transition-none max-console-table:grid max-console-table:grid-cols-[minmax(0,1fr)_auto] max-console-table:items-center max-console-table:rounded-xl max-console-table:bg-[var(--console-card-fill)] max-console-table:py-1"
          >
            {columns.map((c, i) => (
              <td
                role="cell"
                key={c.label}
                className={cx(
                  "min-w-0",
                  c.className,
                  mobileDetails && i > 0 && "max-console-table:!hidden",
                  i === 0 && actions
                    ? "max-console-table:col-start-1 max-console-table:row-start-1"
                    : "max-console-table:col-span-2 max-console-table:flex max-console-table:items-start max-console-table:justify-between max-console-table:gap-4",
                )}
              >
                {i !== 0 && (
                  <span aria-hidden="true" className="shrink-0 text-[13px] text-secondary console-table:hidden">
                    {c.label}
                  </span>
                )}
                <div className={cx("min-w-0", i !== 0 && "max-console-table:text-right")}>{c.cell(row)}</div>
              </td>
            ))}
            {mobileDetails && (
              <td role="cell" colSpan={columns.length} className="max-console-table:col-span-2 console-table:!hidden">
                {mobileDetails(row)}
              </td>
            )}
            {actions && (
              <td
                role="cell"
                className="whitespace-nowrap text-right max-console-table:col-start-2 max-console-table:row-start-1 console-table:w-px"
              >
                {actions(row)}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
