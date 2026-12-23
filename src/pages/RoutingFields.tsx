import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Button,
  Field,
  Input,
  NumberInput,
  SearchableSelect,
  SegmentedControl,
  SegmentedControlItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui";
import type { Key, Provider, ProviderProtocol, ProviderPreset } from "./routing-catalog";

type Option = { id: string; name: string };
type AddressOptions = {
  profiles: Option[];
  allowCustom: boolean;
  protocols?: ProviderProtocol[];
  presets?: ProviderPreset[];
};
const compatible = "openai-compatible";

export function Choice({
  label,
  name,
  options,
  value,
  onValueChange,
}: {
  label: string;
  name: string;
  options: Option[];
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <Field label={label} required>
      <Select name={name} defaultValue={value === "" ? undefined : (value ?? options[0]?.id)} onValueChange={onValueChange} required>
        <SelectTrigger>
          <SelectValue placeholder="请选择" />
        </SelectTrigger>
        <SelectContent>
          {options.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export const addressError = "请填写公网 HTTPS 的 API Base URL，保留版本路径，去掉具体接口、密钥、查询参数和片段。";

export function providerInput(values: FormData, protocols: Pick<ProviderProtocol, "id" | "operation_paths">[] = []) {
  const name = String(values.get("provider_name") ?? "").trim();
  if (!name) throw new Error("请填写供应商名称。");
  const protocol = String(values.get("provider_protocol") || compatible);
  const provider = protocol === compatible ? { name } : { name, protocol };
  if (values.has("base_url")) {
    const base = String(values.get("base_url")).trim();
    let url: URL;
    try {
      url = new URL(base);
    } catch {
      throw new Error(addressError);
    }
    const operations = protocols.find((row) => row.id === protocol)?.operation_paths ?? [];
    const path = url.pathname.toLowerCase().replace(/\/$/, "");
    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      /[\s\\@%?#]/.test(base) ||
      /\/(chat\/completions|responses|models|messages)$/.test(path) ||
      operations.some((suffix) => path.endsWith(suffix))
    ) {
      throw new Error(addressError);
    }
    return { ...provider, base_url: base };
  }
  const profile = values.get("provider_profile");
  if (!profile) throw new Error("请选择供应商的地址模板。");
  return { ...provider, endpoint_profile: String(profile) };
}

export function NewProviderFields({
  profiles,
  allowCustom,
  protocols = [],
  presets = [],
  onDestinationChange,
  onProtocolChange,
}: AddressOptions & { onDestinationChange?: () => void; onProtocolChange?: (id: string) => void }) {
  const [custom, setCustom] = useState(allowCustom);
  const [protocol, setProtocol] = useState(compatible);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const choices = protocols.filter((entry) => !entry.operator_only || !custom);
  const selected = choices.find((entry) => entry.id === protocol);
  const shortcuts = presets.filter((row) => choices.some((entry) => entry.id === row.protocol));
  const preset = shortcuts.findIndex((row) => row.base_url === address && row.name === name && row.protocol === protocol);

  function changeProtocol(id: string) {
    onDestinationChange?.();
    setProtocol(id);
    onProtocolChange?.(id);
  }

  function applyPreset(value: string) {
    const row = shortcuts[Number(value)];
    setName(row?.name ?? "");
    setAddress(row?.base_url ?? "");
    changeProtocol(row?.protocol ?? compatible);
  }

  return (
    <>
      {choices.length > 0 && (
        <div className={custom && shortcuts.length ? "grid min-w-0 gap-3 sm:grid-cols-2" : "min-w-0"}>
          {custom && shortcuts.length > 0 && (
            <Field label="供应商预设">
              <SearchableSelect
                label="供应商预设"
                value={String(preset)}
                searchPlaceholder="搜索供应商"
                options={[
                  { value: "-1", label: "自定义" },
                  ...shortcuts.map((row, index) => ({ value: String(index), label: row.name, description: row.description })),
                ]}
                onValueChange={applyPreset}
              />
            </Field>
          )}
          <Field label="接入协议" required>
            <SearchableSelect
              label="接入协议"
              name="provider_protocol"
              value={protocol}
              searchPlaceholder="搜索协议"
              options={choices.map((row) => ({ value: row.id, label: row.name }))}
              onValueChange={changeProtocol}
            />
          </Field>
        </div>
      )}
      <Field label="供应商名称" required>
        <Input name="provider_name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={256} placeholder="例如，团队模型服务" autoComplete="off" />
      </Field>
      <div className="relative min-w-0">
        {custom ? (
          <Field
            label="API Base URL"
            required
            hint={selected?.hint || "填写公网 HTTPS 根地址，保留 /v1 等路径。无需添加 /chat/completions 或 /responses。"}
          >
            <Input
              name="base_url"
              value={address}
              onChange={(event) => {
                onDestinationChange?.();
                setAddress(event.target.value);
              }}
              required
              type="url"
              inputMode="url"
              placeholder="https://api.example.com/v1"
              maxLength={1024}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
        ) : (
          <div className="grid gap-2">
            <Choice name="provider_profile" label="地址模板" value="" options={profiles} onValueChange={onDestinationChange} />
            {selected && <p className="m-0 text-xs leading-5 text-secondary">{selected.hint}</p>}
          </div>
        )}
        {allowCustom && profiles.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="absolute -top-0.5 right-0"
            onClick={() => {
              changeProtocol(selected?.operator_only ? compatible : protocol);
              setCustom(!custom);
            }}
          >
            {custom ? "使用地址模板" : "自定义地址"}
          </Button>
        )}
      </div>
    </>
  );
}

export function FixedAddress({ provider }: { provider: Provider }) {
  return (
    <div className="min-w-0 space-y-1 text-[13px]">
      <div className="font-medium">API Base URL</div>
      <div className="font-mono [overflow-wrap:anywhere]">{provider.base_url}</div>
      <p className="m-0 text-xs leading-5 text-secondary">密钥只发往此地址。如需更换地址，请新建供应商并录入对应密钥。</p>
    </div>
  );
}

function KeyLimits({ item }: { item?: Key }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {(
        [
          ["max_concurrency", "并发上限", 1],
          ["priority", "优先级", 0],
          ["weight", "权重", 1],
        ] as const
      ).map(([name, label, initial]) => (
        <Field key={name} label={label}>
          <NumberInput
            required
            name={name}
            min={name === "priority" ? -10000 : 1}
            max={10000}
            defaultValue={item ? item[name] : initial}
          />
        </Field>
      ))}
    </div>
  );
}

export function KeyFields({
  item,
  initialProvider,
  providers,
  protocols,
  presets,
  profiles,
  allowCustom,
}: AddressOptions & { item?: Key; initialProvider?: Provider; providers: Provider[] }) {
  const secret = useRef<HTMLInputElement>(null);
  function clearSecret() {
    if (secret.current) secret.current.value = "";
  }
  const available = providers.filter((provider) => provider.configured);
  const canCreate = allowCustom || profiles.length > 0;
  const [mode, setMode] = useState(available.length ? "existing" : "new");
  const [providerId, setProviderId] = useState(
    item?.provider_id ?? initialProvider?.id ?? (available.length === 1 ? available[0].id : ""),
  );
  const provider = providers.find((row) => row.id === providerId);
  const creating = !item && mode === "new";
  const [newProtocol, setNewProtocol] = useState(compatible);
  const kind = protocols?.find((p) => p.id === (creating ? newProtocol : provider?.protocol));
  return (
    <>
      {!item && available.length > 0 && canCreate && (
        <SegmentedControl
          aria-label="选择供应商"
          value={mode}
          onValueChange={(value) => {
            clearSecret();
            setNewProtocol(compatible);
            setMode(value);
          }}
          className="!w-full"
        >
          <SegmentedControlItem className="flex-1" value="existing">
            已有供应商
          </SegmentedControlItem>
          <SegmentedControlItem className="flex-1" value="new">
            新供应商
          </SegmentedControlItem>
        </SegmentedControl>
      )}
      {creating ? (
        <NewProviderFields
          profiles={profiles}
          allowCustom={allowCustom}
          protocols={protocols}
          presets={presets}
          onProtocolChange={setNewProtocol}
          onDestinationChange={clearSecret}
        />
      ) : (
        <>
          {!item && (
            <Choice
              name="provider_id"
              label="所属供应商"
              options={available}
              value={providerId}
              onValueChange={(id) => {
                clearSecret();
                setProviderId(id);
              }}
            />
          )}
          {provider && kind && (
            <p className="m-0 text-[13px] text-secondary">接入协议 · {kind.name}</p>
          )}
          {provider &&
            (provider.base_url ? (
              <FixedAddress provider={provider} />
            ) : kind && kind.id !== compatible ? (
              <p className="m-0 text-[13px] text-secondary">地址模板 · {provider.endpoint_profile}</p>
            ) : (
              <Choice
                key={providerId}
                name="endpoint_profile"
                label="地址模板"
                onValueChange={clearSecret}
                options={[
                  { id: "__inherit", name: "继承供应商" + (provider?.endpoint_profile ? " · " + provider.endpoint_profile : "") },
                  ...profiles,
                ]}
                value={item?.endpoint_profile ?? "__inherit"}
              />
            ))}
        </>
      )}
      <Field label="Key 名称" required>
        <Input required name="name" defaultValue={item?.name ?? ""} maxLength={256} placeholder="用于区分项目或账号" />
      </Field>
      {item ? (
        <KeyLimits item={item} />
      ) : (
        <>
          {kind?.secret_label === "" ? (
            <p className="m-0 text-[13px] text-secondary">使用已登记的免密连接，不发送凭据。</p>
          ) : (
            <Field label={kind?.secret_label ?? "API Key"} required hint="密钥加密保存。切换供应商、协议或地址后需重新输入。">
              <Input ref={secret} required type="password" name="secret" autoComplete="new-password" maxLength={8192} />
            </Field>
          )}
          <details className="group min-w-0 rounded-xl bg-secondary-fill">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-ghost-hover [&::-webkit-details-marker]:hidden">
              <span className="font-medium">高级设置</span>
              <span className="min-w-0 flex-1 truncate text-xs text-secondary">共享额度组、并发上限、优先级和权重</span>
              <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
            </summary>
            <div className="grid gap-4 px-3 pt-1 pb-4">
              <Field label="共享额度组" hint="共用账号或项目额度的 Key 必须使用同一组。">
                <Input name="quota_group_id" maxLength={256} />
              </Field>
              <KeyLimits />
            </div>
          </details>
        </>
      )}
    </>
  );
}
