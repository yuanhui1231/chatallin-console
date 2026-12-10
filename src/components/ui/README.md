# Console UI 组件库

这一目录是可供业务页面复用的 React 组件库。`/ui-preview` 使用本地示例数据，不需要登录，也不调用 Gateway。实现依据用户提供的 Console 截图和可识别的 CDS 语义样式，并非官方组件或逐像素复刻；没有复制私有运行时代码或字体。浮层、选择器和导航使用 Radix，命令搜索使用 cmdk。

新增及调整组件样式应使用 Tailwind 工具类。Button / IconButton / TooltipButton / Spinner、Tooltip、Checkbox、Switch、Dialog / AlertDialog、Select、SearchableSelect、Command 和 DropdownMenu 已迁移，新增 Slider 和 SegmentedControl 同样使用 Tailwind；弹窗进出动画使用 `tw-animate-css`。Input、圆形 Radio、ContextMenu、Popover 和其他旧组件仍依赖现有 `ui.css`，不可视为全库迁移完成。

## 引入和主题

从 `src/components/ui` 引入组件；入口需加载 `styles/fonts.css`、`styles/tokens.css`、`styles/themes.css`、`styles/motion.css`、`components/ui/ui.css`。项目的 Tailwind 语义色映射位于 `theme.css`。在 `document.documentElement` 设置 `data-theme="light"` 或 `data-theme="dark"`；未设置时使用深色。组件默认继承容器字体，推荐使用 `var(--ds-font-sans)`。预览页主题偏好使用独立的 `deerflow-ui-preview-theme`，不修改后台主题偏好。字体文件的使用及重命名授权尚待用户补充确认。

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
| Button / IconButton / TooltipButton | `variant`: primary、secondary、outline、ghost、danger；`size`: sm、default、lg、icon；`loading` 禁用操作并设置 `aria-busy`；`leftIcon` / `rightIcon` 装饰性图标。IconButton 必须提供 `label`，默认用该标签作为提示，也可传 `tooltip` 覆盖或 `tooltipDisabled` 关闭。TooltipButton 支持 `tooltip`、`tooltipSide`、`tooltipOnFocus` 和 `tooltipOnPress`；提示仅用于非交互说明。`tooltipOnPress` 默认关闭，开启后触屏点击仍会触发按钮原有操作。禁用 / 加载按钮的提示只支持指针悬停，不能依赖它提供唯一的禁用原因。使用已有 TooltipTrigger 包裹 IconButton 时应设置 `tooltipDisabled` 避免重复提示。`asChild` 不支持 disabled、loading 和图标 props，禁用时使用原生 Button。 |
| Input / Textarea / Field | Field 接受 `label`、`hint`、`error`、`required` 和一个子控件，关联标签、描述和错误。`required` 提供视觉及 ARIA 提示，原生表单校验仍需在 Input 上设置 `required`。Select 可作为 Field 子项。 |
| Select / Checkbox / RadioGroup / Radio / Switch | 使用 Radix 的 `value`、`defaultValue`、`onValueChange` 或 checked 状态；必须提供可访问标签。Select 通过 Trigger、Value、Content、Item 组合。 |
| Slider / SegmentedControl | Slider 使用 Radix 数值数组 `value` / `defaultValue`、`onValueChange`、`onValueCommit`、`min`、`max`、`step` 和 `name`，提供 `aria-label` 或 `aria-labelledby`；多滑块使用 `thumbLabels` 分别命名，表单字段名遵循 Radix 的 `name[]` 约定。SegmentedControl / SegmentedControlItem 使用 RadioGroup 的受控或非受控 API，并提供组标签；二者目前只支持水平布局。分段选中背景根据尺寸移动，支持减少动态效果。 |
| Badge / Spinner / Skeleton | Badge 支持 neutral、success、warning、danger、info；Spinner 可用 `label` 或 `decorative`；Skeleton 为装饰性占位。 |
| Dialog / AlertDialog | Content 接受 `title` 和 `description`（AlertDialog 必填）；Trigger、Close、Cancel、Action 可与 Button 的 `asChild` 组合。普通 Dialog 的 `closeDisabled` 仅禁用关闭按钮；若保存中不能关闭，调用方也需阻止 Escape 和外部点击，并拒绝关闭状态变更。普通 Dialog 默认优先聚焦第一个可用表单字段，调用方可通过 `onOpenAutoFocus` 阻止默认行为；焦点限制、Escape 和焦点恢复由 Radix 管理。普通 Dialog 内嵌 AlertDialog 时，底层内容暗化并模糊。 |
| DropdownMenu / ContextMenu / Popover / Tooltip | 使用对应 Trigger、Content 和 Item；Tooltip 需要 TooltipProvider；交互及定位由 Radix 管理。 |
| ToastProvider / useToast | 在应用外层包裹 Provider，调用 `toast({ title, description? })`；通知可关闭并自动消失。 |
| Card / Separator / Tabs / Sidebar / NavigationMenu / Breadcrumb / Collapsible / ScrollArea | 使用对应 DOM 或 Radix props；Tabs、NavigationMenu 和 Collapsible 由各子组件组合。导航链接应指向真实地址并标示当前位置。ScrollArea 需由调用方指定高度。 |
| ConsoleShell / ConsoleNavItem / ConsoleNavLink / ConsoleNavGroup / ConsoleCard / ConsoleMetricCard / ConsoleSection / ConsoleSearchButton | 控制台框架和仪表板的可组合视觉构件，使用 Tailwind 及语义主题变量。Shell 的移动导航为受控 Dialog，切换到桌面视口时关闭；导航项使用 `current` 标记当前页面。ConsoleCard 的 `asChild` 接受一个可交互子元素，避免嵌套按钮。搜索按钮本身只触发回调，搜索内容和实际动作由调用方提供。 |
| Table / DataTable / Pagination | DataTable 接收 `rows`、`columns`、`rowKey`、`pageSize` 和 `emptyMessage`；列用 `cell` 渲染，提供 `sortValue` 开启客户端排序。Pagination 使用 `page`、`totalPages`、`onPageChange`。数据量大、服务端排序/分页需另行实现。 |
| EmptyState / Avatar / StatusIndicator / CodeBlock | EmptyState 接收 title、description、icon、action；Avatar 接收 src、alt、fallback；状态提供文本而不是仅用颜色；CodeBlock 复制依赖安全上下文的 Clipboard API，失败时保留可选择文本。 |
| SearchInput / SearchableSelect / FilterBar / DatePicker | SearchableSelect 接收 `label`、`options`、`value` / `defaultValue`、`onValueChange`，选项可提供 `description` 和 `disabled`；`searchPlaceholder` 自定义搜索提示。搜索匹配标签和描述，选择或 Escape 后关闭并恢复焦点。DatePicker 使用文本输入和 Radix Popover + react-day-picker，值为 `YYYY-MM-DD`，支持 `name`、`required`、`min`、`max`、`disabled`、`readOnly`、受控 / 非受控和表单重置。无效或超范围文本通过原生表单有效性校验拦截。日历按本地日期处理，不使用 UTC 转换；月份和标签目前为中文。改为文本输入后不提供原生日期输入的 `valueAsDate` / `valueAsNumber` 或 `step` 语义。 |
| DateRangeFilter | `label` 指定筛选名称；`value` / `defaultValue` 接收 `{ from: "YYYY-MM-DD", to: "YYYY-MM-DD" }` 或 `null`（所有时间），`onValueChange` 返回相同格式。支持 `min`、`max`、`disabled`，可用 `today` 固定参考日期；日期按本地日历计算。快捷项立即提交，列表可用方向键、Home、End 和 Enter / 空格操作；手选后点击“应用”提交，Escape 放弃草稿。7 天和 30 天均包含参考日，并受 `min` / `max` 限制。 |
| Command / CommandGroup / CommandItem / Form / ConfirmationDialog | Command 使用受控 `open`、`onOpenChange`，可设置 `label`、`placeholder`，开启 `shortcut` 后用 ⌘/Ctrl+K 切换；CommandGroup 使用 `heading`，CommandItem 支持 `value`、`keywords`、`icon`、`disabled` 和 `onSelect`。选择后的动作和关闭由调用方决定；使用 `shortcut` 时避免同时挂载多个快捷键监听器。Form 是表单布局，不提供校验框架；ConfirmationDialog 接受标题、说明、确认回调与可选 destructive 样式。 |

单日期和日期范围是独立组件；两者的日历采用六周网格与星期一开头，浮层使用视口碰撞避让并在空间不足时内部滚动。单日期样式参考了已测量的官方范围日历，尚无对应官方单日期组件证据；浮层不会推开页面中的其他控件。

## 验证边界

`npm test` 覆盖字段关联、键盘切换、对话框退出及焦点恢复、搜索选择、排序分页、确认和通知等行为；`npm run build` 检查 TypeScript 和生产构建。预览支持明暗主题、桌面与移动尺寸以及交互式检查。现有参考没有涵盖每个组件和状态，尚需逐项进行真实 Console 的视觉比对、完整键盘/读屏及跨浏览器验收，不能据此标记整套组件已通过最终验收。

按组件的证据、差异和未完成项见 [视觉审计记录](../../../UI_VISUAL_AUDIT.md)。预览的状态检查区展示真实交互状态；小屏表格可横向滚动。
