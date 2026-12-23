import type { User } from "../api";
import type { Binding } from "./routing-catalog";

export const endpoint = "/model-routing/billing";
export const rateLabels = { input: "输入", output: "输出", cache_read: "缓存读取", cache_write: "缓存写入" };
export const limits = {
  day_tokens: "每日 Token",
  month_tokens: "每月 Token",
  day_cost: "每日费用（元）",
  month_cost: "每月费用（元）",
  concurrency: "并发上限",
};
export const statuses = {
  pending: "待确认",
  missing: "回执不完整",
  unpriced: "未定价",
  measured: "仅计量",
  charged: "已扣费",
  unpaid: "待处理",
  waived: "已豁免",
};
export type Policy = {
  debit?: boolean;
  models?: string[];
  day_tokens?: number;
  month_tokens?: number;
  day_cost?: string;
  month_cost?: string;
  concurrency?: number;
};
export type Account = { balance: string; revision: number; policy_revision: number; policy: Policy };
export type Rates = Record<keyof typeof rateLabels, string>;
export type Rule = { threshold?: number; schedule?: "go" | "cn"; alternate?: Rates; original?: Rates };
export type Tariff = {
  official_rule?: Rule;
  id: string;
  vendor: string;
  model: string;
  currency: "CNY" | "USD";
  original: Rates;
  rates: Rates;
  rule: Rule;
  source: string;
  checked: string;
  note: string;
  fx?: string;
  fx_date?: string;
  fx_source?: string;
  revision: number;
  customized: boolean;
};
export type Library = { library: Tariff[]; multipliers: Record<string, string> };
export type Price = {
  multiplier: string;
  reference?: Tariff;
  rule: Rule;
  binding_id: string;
  logical_model_id: string;
  upstream_model_id: string;
  revision: number;
  created: string;
  operator: string;
  rates: Record<keyof typeof rateLabels, string>;
};
type Attempt = {
  attempt_id: string;
  user_id: string | null;
  created: string;
  key_id: string;
  provider_id: string;
  logical_model_id: string;
  upstream_model_id: string;
  price_revision: number;
  status: keyof typeof statuses;
  cost: string | null;
  standard_cost: string | null;
  multiplier?: string;
  band?: string;
  state: string;
} & Record<keyof typeof rateLabels, number | null>;
type Totals = { calls: number; tokens: number; unknown: number; standard: string; known: string; charged: string };
type Group = Totals & { input: number; output: number };
export type Report = Library & {
  enabled: boolean;
  revision: number;
  accounts: Record<string, Account>;
  prices: Price[];
  ledger: {
    id: number;
    user_id: string;
    delta: string;
    balance: string;
    reason: string;
    operator: string | null;
    attempt_id: string | null;
    created: string;
  }[];
  ledger_more: boolean;
  attempts: Attempt[];
  more: boolean;
  keys: (Group & { key_id: string })[];
  providers: (Group & { provider_id: string })[];
  users: (Group & { user_id: string | null })[];
  models: (Group & { logical_model_id: string })[];
  days: (Group & { date: string })[];
  summary: Totals;
  current?: Pick<Policy, "day_cost" | "month_cost" | "day_tokens" | "month_tokens">;
};
export type Edit =
  | { kind: "switch"; enabled: boolean; revision: number; count: number }
  | { kind: "policy"; user: User; account?: Account }
  | { kind: "adjust"; user: User; account?: Account }
  | {
      kind: "price";
      binding: Binding;
      name: string;
      current?: Price;
      revision: number;
      library: Tariff[];
      multiplier: string;
    }
  | { kind: "template"; name: string; current: Tariff; reset: boolean }
  | { kind: "resolve"; attempt: Attempt; name: string; action: "collect" | "waive" };

export const yuan = (amount?: string | null) => (amount == null ? "未知" : "¥" + amount);
export const pairs = <T extends Record<string, string>>(record: T) => Object.entries(record) as [keyof T & string, string][];
export const showTime = (stamp: string) => stamp.slice(0, 19).replace("T", " ");
