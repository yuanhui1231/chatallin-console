# Console UI 组件库

这一目录是可供业务页面复用的 React 组件库。`/ui-preview` 使用本地示例数据，不需要登录，也不调用 Gateway。实现依据用户提供的 Console 截图和可识别的 CDS 语义样式，并非官方组件或逐像素复刻；没有复制私有运行时代码或字体。浮层、选择器和导航使用 Radix，命令搜索使用 cmdk。

新增及调整组件样式应使用 Tailwind 工具类。Button / IconButton / TooltipButton / Spinner / Skeleton、Tooltip、Checkbox、Switch、Dialog / AlertDialog、Select、SearchableSelect、Command 和 DropdownMenu 已迁移，新增 Slider 和 SegmentedControl 同样使用 Tailwind；弹窗进出动画使用 `tw-animate-css`。Input、Textarea、Field、Radio 已改用 Tailwind。ContextMenu、Popover、Tabs、DataTable 等仍使用 `ui.css`。

## 引入和主题

从 `src/components/ui` 引入组件；入口按 `src/main.tsx` 加载 `styles.css`、`theme.css`、`styles/tokens.css`、`styles/themes.css`、`styles/motion.css`、`components/ui/ui.css`。项目的 Tailwind 语义色映射位于 `theme.css`。在 `document.documentElement` 设置 `data-theme="light"` 或 `data-theme="dark"`；未设置时使用深色。组件默认继承容器字体，推荐使用 `var(--ds-font-sans)`。预览页主题偏好使用独立的 `deerflow-ui-preview-theme`，不修改后台主题偏好。构建使用系统字体回退。

业务页和 `/ui-preview` 分开加载。日历通过 `date-picker.tsx` 和 `date-range-filter.tsx` 导出，业务页没有使用日历时不会下载日历依赖。预览页的主题偏好不影响业务页。

ConsoleShell 桌面侧栏与正文位于同一文档网格，侧栏在正常滚动时粘附顶栏下方，导航内容可以独立滚动；移动端继续使用受控 Dialog。边界回弹取决于浏览器和操作系统，不由组件模拟。

SearchInput 的外层接收 `className`，其余原生输入属性传给搜索输入；点击图标区域会聚焦输入框。Table 的外层负责横向滚动，表格内容仍由调用方提供；不具备行点击行为的表格不会伪装为可点击。

控制台框架使用独立的 `--console-page-bg`、`--console-chrome-bg`、`--console-card-fill` 和 `--console-card-hover`，以区分页底、导航及卡片；模型色块使用 `--console-model-*`。它们不替换普通浮层所用的 `--surface-2`。

```tsx
import { Button, Field, Input } from "./components/ui";

<Field label="名称" hint="用于显示" error={error} required>
  <Input required value={name} onChange={(event) => setName(event.target.value)} />
</Field>
<Button variant="primary" loading={saving} onClick={save}>保存</Button>
```

## API 与使用规范

组件接受标准 DOM 或对应 Radix props，以下列出额外约定。可组合组件按 `Root / Trigger / Content / Item` 的顺序使用，支持 Radix 的受控和非受控状态。

| 组件 | 关键 API 和约束 |
| --- | --- |
| Button / IconButton / TooltipButton | `variant`: primary、secondary、outline、ghost、danger；`size` 支持 xs、sm、default、lg、icon。加载时保留宽度和可访问名称，禁用操作并设置 `aria-busy`。secondary 与 ghost 支持 `aria-pressed` 选中态。`leftIcon` / `rightIcon` 装饰性图标。IconButton 必须提供 `label`，默认用该标签作为提示，也可传 `tooltip` 覆盖或 `tooltipDisabled` 关闭。TooltipButton 支持 `tooltip`、`tooltipSide`、`tooltipOnFocus` 和 `tooltipOnPress`；提示仅用于非交互说明。`tooltipOnPress` 默认关闭，开启后触屏点击仍会触发按钮原有操作。禁用 / 加载按钮的提示只支持指针悬停，不能依赖它提供唯一的禁用原因。使用已有 TooltipTrigger 包裹 IconButton 时应设置 `tooltipDisabled` 避免重复提示。`asChild` 不支持 disabled、loading 和图标 props，禁用时使用原生 Button。 |
| Input / Textarea / Field | Field 接受 `label`、`hint`、`error`、`required` 和一个子控件，关联标签、描述和错误。`required` 提供视觉及 ARIA 提示，原生表单校验仍需在 Input 上设置 `required`。Select 可作为 Field 子项。 |
| Select / Checkbox / RadioGroup / Radio / Switch | 使用 Radix 的 `value`、`defaultValue`、`onValueChange` 或 checked 状态；必须提供可访问标签。Select 通过 Trigger、Value、Content、Item 组合。 |
| Slider / SegmentedControl | Slider 使用 Radix 数值数组 `value` / `defaultValue`、`onValueChange`、`onValueCommit`、`min`、`max`、`step` 和 `name`，提供 `aria-label` 或 `aria-labelledby`；多滑块使用 `thumbLabels` 分别命名，表单字段名遵循 Radix 的 `name[]` 约定。SegmentedControl / SegmentedControlItem 使用 RadioGroup 的受控或非受控 API，并提供组标签；二者目前只支持水平布局。分段选中背景根据尺寸移动，支持减少动态效果。 |
| Badge / Spinner / Skeleton / SkeletonGroup | Badge 支持 neutral、success、warning、danger、info。Spinner 和单个 Skeleton 默认提示加载中，可用 `label` 指定名称，纯装饰时使用 `decorative`。用 SkeletonGroup 包裹多个 Skeleton 时只保留一个加载状态。系统启用减少动态效果时停用动画。 |
| Dialog / AlertDialog | Content 接受 `title` 和 `description`（AlertDialog 必填）；Trigger、Close、Cancel、Action 可与 Button 的 `asChild` 组合。普通 Dialog 的 `closeDisabled` 仅禁用关闭按钮；若保存中不能关闭，调用方也需阻止 Escape 和外部点击，并拒绝关闭状态变更。普通 Dialog 默认优先聚焦第一个可用表单字段，调用方可通过 `onOpenAutoFocus` 阻止默认行为；焦点限制、Escape 和焦点恢复由 Radix 管理。普通 Dialog 内嵌 AlertDialog 时，底层内容暗化并模糊。 |
| DropdownMenu / ContextMenu / Popover / Tooltip | 使用对应 Trigger、Content 和 Item；Tooltip 需要 TooltipProvider；交互及定位由 Radix 管理。 |
| ToastProvider / useToast | 在应用外层包裹 Provider，调用 `toast({ title, description? })`；通知可关闭并自动消失。 |
| Card / Separator / Tabs / Sidebar / NavigationMenu / Breadcrumb / Collapsible / ScrollArea | 使用对应 DOM 或 Radix props；Tabs、NavigationMenu 和 Collapsible 由各子组件组合。导航链接应指向真实地址并标示当前位置。ScrollArea 需由调用方指定高度。可提供 `aria-label` 或 `aria-labelledby` 命名滚动区域，Tab 可聚焦滚动视口。 |
| ConsoleShell / ConsoleNavItem / ConsoleNavLink / ConsoleNavGroup / ConsoleCard / ConsoleMetricCard / ConsoleSection / ConsoleSearchButton | 控制台框架和仪表板的可组合视觉构件，使用 Tailwind 及语义主题变量。Shell 的移动导航为受控 Dialog，切换到桌面视口时关闭；导航项使用 `current` 标记当前页面。ConsoleCard 的 `asChild` 接受一个可交互子元素，避免嵌套按钮。搜索按钮本身只触发回调，搜索内容和实际动作由调用方提供。 |
| ConsolePageHeader | 传入 `title` 和 `subtitle`，通过 `children` 放置操作组。窄屏下操作组随标题换行。 |
| ConsoleTable | 用 `label` 命名表格，配合 `columns`、`rows`、`rowKey`、`empty` 和可选的 `actions(row)`。首列用于识别记录。小于 70rem 时保留表头及表格语义，将每行显示为卡片，字段旁重复的视觉标签对辅助技术隐藏。可用列的 `headerClassName` 对齐数值表头。密集数值可用 `mobileDetails(row)` 在窄屏下替换首列以外的数据列，首列和行操作仍保留。筛选和分页由页面负责。 |
| Table / DataTable / Pagination | DataTable 可通过 `label` 同时命名表格和分页导航。数据减少时页码回退到有效范围。DataTable 接收 `rows`、`columns`、`rowKey`、`pageSize` 和 `emptyMessage`；列用 `cell` 渲染，提供 `sortValue` 开启客户端排序。Pagination 使用 `page`、`totalPages`、`onPageChange`。数据量大、服务端排序/分页需另行实现。 |
| EmptyState / Avatar / StatusIndicator / CodeBlock | EmptyState 接收 title、description、icon、action；Avatar 接收 src、alt、fallback；状态提供文本而不是仅用颜色；CodeBlock 复制依赖安全上下文的 Clipboard API，失败时显示手动复制提示。成功提示在两秒后或内容更新时清除。 |
| SearchInput / SearchableSelect / FilterBar / DatePicker | SearchableSelect 接收 `label`、`options`、`value` / `defaultValue`、`onValueChange`，选项可提供 `description` 和 `disabled`；`searchPlaceholder` 自定义搜索提示。支持 Field 的错误描述和必填提示，传 `name` 可提交选项值。非受控模式下表单重置会恢复默认选项。按 ↓ 展开，搜索匹配标签和描述，选择或 Escape 后关闭并恢复焦点。DatePicker 使用文本输入和 Radix Popover + react-day-picker，值为 `YYYY-MM-DD`，支持 `name`、`required`、`min`、`max`、`disabled`、`readOnly`、受控 / 非受控和表单重置。无效或超范围文本通过原生表单有效性校验拦截。日历按本地日期处理，不使用 UTC 转换；月份和标签目前为中文。改为文本输入后不提供原生日期输入的 `valueAsDate` / `valueAsNumber` 或 `step` 语义。 |
| DateRangeFilter | `label` 指定筛选名称；`value` / `defaultValue` 接收 `{ from: "YYYY-MM-DD", to: "YYYY-MM-DD" }` 或 `null`（所有时间），`onValueChange` 返回相同格式。支持 `min`、`max`、`disabled`，可用 `today` 固定参考日期；日期按本地日历计算。空间不足时日期区可滚动，应用按钮保持可见。快捷项立即提交，列表可用方向键、Home、End 和 Enter / 空格操作；手选后点击“应用”提交，Escape 放弃草稿。7 天和 30 天均包含参考日，并受 `min` / `max` 限制。 |
| Command / CommandGroup / CommandItem / Form / ConfirmationDialog | Command 使用受控 `open`、`onOpenChange`，可设置 `label`、`placeholder`，开启 `shortcut` 后用 ⌘/Ctrl+K 切换，焦点位于其他对话框、菜单或列表框时跳过全局搜索；CommandGroup 使用 `heading`，CommandItem 支持 `value`、`keywords`、`icon`、`disabled` 和 `onSelect`。选择后的动作和关闭由调用方决定；使用 `shortcut` 时避免同时挂载多个快捷键监听器。Form 是表单布局，不提供校验框架；ConfirmationDialog 接受标题、说明、确认回调与可选 destructive 样式。 |

单日期和日期范围是独立组件；两者的日历采用六周网格与星期一开头，浮层使用视口碰撞避让并在空间不足时内部滚动。单日期样式参考了已测量的官方范围日历，尚无对应官方单日期组件证据；浮层不会推开页面中的其他控件。

## 用量与反馈

[交互示例](http://127.0.0.1:5176/ui-preview#usage-widgets)使用本地数据。以下组件从 `src/components/ui` 统一导出。样式使用 Tailwind 和现有明暗主题变量，不需要引入新的图片、字体或运行时依赖。

| 组件 | 用法与约束 |
| --- | --- |
| NumberInput | 与 Field 组合。沿用原生数字输入的 `value`、`defaultValue`、`onChange`、`min`、`max`、`step`、`name`、`required` 和 ref。空值保留为空字符串。方向键使用原生步进，`step="any"` 或 `showSteppers={false}` 隐藏步进按钮。 |
| Banner | `variant` 可选 neutral、info、success、warning、danger。支持 `title`、正文、`action` 和 ref。danger 默认使用 alert，其他类型默认静默，动态成功提示可传 `role="status"`。 |
| InfoTip | `label` 是按钮的可访问名称，正文是简短纯文本。悬停、聚焦或触屏点击显示，支持 `side`。需要链接、按钮等交互内容时使用 Popover。 |
| Shortcut | `keys` 按数组顺序渲染键帽。可通过 `label` 提供完整读法。快捷键绑定由调用方管理。 |
| Meter | 接收 `label`、`value`、`max`（默认 100），支持 `shape="ring"` 和默认条形。达到 75% 提醒，达到 90% 标红，可传 `tone` 固定颜色。视觉值限制在 0 到上限之间，缺失值或无效上限显示未知。已有文字读数时可用 `compact`。 |
| StackedMeter | `segments` 接收非负数值、名称和可选颜色，按各项占总和的比例展示，图例标出原始值。总和为零时显示空轨道。 |
| BarChart | `data` 每项包括 `label`、可选的 `shortLabel` 和非负的 `value`，`null` 表示缺失。支持 `formatValue` 和 `emptyMessage`。适合短序列，聚焦后可按左右方向键、Home、End 和 Escape 查看或收起读数。 |

```tsx
import { Field, NumberInput, Meter, BarChart } from "./components/ui";

<Field label="并发上限" required>
  <NumberInput name="limit" min={1} max={10000} defaultValue={10} required />
</Field>
<Meter label="并发占用" value={8} max={10} shape="ring" />
<BarChart label="每日用量" data={[{ label: "周一", value: 0 }, { label: "周二", value: null }]} />
```

## 表格操作、文件选择与多系列图表

打开[交互示例与全局配色](http://127.0.0.1:5176/ui-preview#workflows)可切换图表布局、查看截断内容、使用行操作菜单，并在本地选择文件。

| 组件 | 用法与约束 |
| --- | --- |
| ButtonGroup | 用 `label` 标识操作组，`vertical` 控制纵向布局，`joined` 使相邻按钮贴合。每个按钮保持自己的 Tab 焦点。 |
| TableRowActions | 放入表格操作单元格，传入 `label` 和 `actions`。每个操作提供唯一的 `label` 和 `onSelect(opener)`，可指定 `disabled` 或 `destructive`。窄于 768 px 默认只直接显示第一项。`desktopLimit` 限制宽屏直接显示的项数，`collapseAfter` 可同时覆盖两个尺寸。菜单项支持 `icon`，连续危险操作前会插入分隔线。菜单动作会传回持久的触发按钮，供对话框关闭后恢复焦点。确认流程由调用方负责。 |
| OverflowTooltip | 子项是纯文本，用 `className` 限制宽度。实际溢出时才提供键盘焦点和完整文本提示。 |
| RelativeTime | `value` 接收 Date、带时区的日期字符串或毫秒时间戳。最近 30 天内按分钟、小时或天展示，聚焦或悬停可查看本地完整时间。时间为空或无效时显示 `fallback`。可用 `now` 固定预览时间。 |
| FileUpload / DropZone | FileUpload 支持选择、拖放与移除。用 `accept` 指定扩展名或 MIME 类型，`maxFiles` 默认 1，`maxBytes` 限定单个文件字节数。多文件追加时整批校验，失败保留之前的选择。传入 `files` 和 `onFilesChange` 可受控使用。DropZone 可单独通过 `onFiles` 接收拖入文件，需要由调用方提供键盘选择入口。组件只把 File 对象交给调用方，不发起网络传输。 |
| ChartLegend / BarChart | 使用 `series` 定义系列键和名称，`data` 每项用 `values` 提供对应读数。BarChart 自动显示图例，默认分组，传入 `stacked` 可堆叠。颜色按顺序循环使用 8 个主题色。缺失值标为未知，堆叠高度只计算已知读数。 |

```tsx
<BarChart
  label="每日输入和输出"
  series={[{ key: "input", label: "输入" }, { key: "output", label: "输出" }]}
  data={[{ label: "周一", values: { input: 420, output: 80 } }]}
/>
```

### 配色核对

在 Chrome 中分别对参考样式表的 `.cds-root[data-mode=light]` 和 `.cds-root[data-mode=dark]` 读取计算值。全局主题定义在 `src/styles/themes.css`，Tailwind 映射在 `src/theme.css`，控制台框架单独使用 `--console-*`。页面首次渲染和切换时均同步浏览器主题色。预览与后台各自保存主题偏好。

| 对象 | 浅色 | 深色 |
| --- | --- | --- |
| 页面 / 面板 / 菜单 | #fff / #fff / #fff | #191919 / #1f1f1f / #303030 |
| 正文 / 次级文字 | 黑色 90% / 60% | 白色 93% / 57% |
| 主按钮 / 悬停 | #191919 / #3c3c3c | #efefef / #d7d7d7 |
| 图表前两色 | #257de0 / #f47230 | #338ced / #e76624 |

深色普通危险按钮的底色取 #d8393a，白字对比度约为 4.60:1。参考色 #dc3c3d 与白字的对比度约为 4.41:1。保留原先单独校准的仪表板卡片色和模型插画色。自动化检查覆盖常用页面的可见文本，未覆盖所有悬停、禁用、操作系统高对比度及读屏状态。

### 参考范围

参考 Deployments 页面加载的生产资源。加载占位分组、按钮选中态和分段控件高度分别见 `2hm45uv7be-03.js`、`1i17-8f94ficg.js` 和 `2jdb2uq2xy10z.js`。深色选中按钮文字采用参考蓝色 250（#84b9f3），以提高选中底色上的对比度。可在本地 chunks 的 `09nfjva1_t5lu.js` 核对 NumberInput，在 `2fvmz_amyay5o.js` 核对 Banner，在 `3iyaps0p4rsh7.js` 核对 Shortcut，在 `01ee21gv873dv.js`、`2vsr6zjlo0f-6.js` 和 `3vm3wal6tiecs.js` 核对 InfoTip、用量环、Meter 和 StackedMeter。表格及提示参考 `3cpfge0_btudr.js`、`42k6mvavnph7m.js`、`1tuhkcqz9r4_p.js` 和 `3epf756n04qc1.js`。文件选择参考 `38lv3yxq6r5n5.js`，图表参考 `284njjc3dd3sn.js` 和 `3vm3wal6tiecs.js`。

## 细节复查

在 [状态检查](http://127.0.0.1:5176/ui-preview#state-audit) 可切换“置顶”、检查加载按钮宽度和日期范围。用 ⌘/Ctrl + K 搜索 `SkeletonGroup` 查看组合占位。桌面精细指针下默认控件高度为 28 px，触屏为 32 px。XS、Small 和 Large 分别为 24、28 和 40 px。

Chrome 模拟宽度 320 至 1440 px，预览页没有整页横向溢出，窄屏的分区导航和按钮状态表允许局部滚动。使用本地模拟接口检查预览、登录、仪表板、用量、用户、模型和路由页面的明暗主题。Select 和 DropdownMenu 展开期间，axe 会对 Radix 隐藏的背景和页面地标发出提示。已检查键盘焦点在菜单内移动及 Escape 后返回触发按钮的行为，仍需使用真实读屏软件复核。

## 验证边界

`npm test` 覆盖字段关联、键盘切换、对话框退出及焦点恢复、搜索选择、排序分页、确认和通知等行为；`npm run build` 检查 TypeScript 和生产构建。预览支持明暗主题、桌面与移动尺寸以及交互式检查。现有参考没有涵盖每个组件和状态，尚需逐项进行真实 Console 的视觉比对、完整键盘/读屏及跨浏览器验收，不能据此标记整套组件已通过最终验收。

按组件的证据、差异和未完成项见 [视觉审计记录](../../../UI_VISUAL_AUDIT.md)。预览的状态检查区展示真实交互状态；小屏表格可横向滚动。
