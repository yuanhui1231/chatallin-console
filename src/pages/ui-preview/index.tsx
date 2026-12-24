import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Box, ChevronDown, CircleHelp, FileCode2, LayoutDashboard, Moon, Plus, Search, Sun } from "lucide-react";
import { type Theme } from "../../theme";
import { applyPreviewTheme, readPreviewTheme } from "./preview-theme";
import { StateAudit } from "./state-audit";
import { ButtonGroup, FileUpload, OverflowTooltip, RelativeTime, TableRowActions, Banner, BarChart, InfoTip, Meter, NumberInput, Shortcut, StackedMeter, AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogTrigger, Avatar, Badge, Breadcrumb, BreadcrumbItem, Button, Card, Checkbox, CodeBlock, Collapsible, CollapsibleContent, CollapsibleTrigger, Command, CommandGroup, CommandItem, ConfirmationDialog, ConsoleCard, ConsoleMetricCard, ConsoleNavGroup, ConsoleNavItem, ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, DataTable, DatePicker, Dialog, DialogClose, DialogContent, DialogTrigger, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, EmptyState, Field, FilterBar, Form, IconButton, Input, NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList, Pagination, Popover, PopoverContent, PopoverTrigger, Radio, RadioGroup, ScrollArea, SearchableSelect, SearchInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Separator, Sidebar, Skeleton, SkeletonGroup, Spinner, StatusIndicator, Switch, Table, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, ToastProvider, TooltipProvider, useToast } from "../../components/ui";
import "./preview.css";

const groups = [{ id: "foundations", label: "设计基础" }, { id: "controls", label: "基础控件", keywords: ["Button", "Input", "Select", "Checkbox", "Spinner", "Skeleton", "SkeletonGroup", "骨架屏"] }, { id: "overlays", label: "浮层与反馈" }, { id: "navigation", label: "布局与导航", keywords: ["Tabs", "Breadcrumb", "ScrollArea"] }, { id: "console-layout", label: "控制台框架" }, { id: "data", label: "数据展示", keywords: ["DataTable", "Pagination", "CodeBlock"] }, { id: "usage-widgets", label: "用量与反馈", keywords: ["NumberInput", "Meter", "StackedMeter", "BarChart", "Shortcut", "InfoTip", "Banner", "柱状图", "数字输入", "并发"] }, { id: "workflows", label: "表格操作与文件选择", keywords: ["ButtonGroup", "TableRowActions", "FileUpload", "DropZone", "OverflowTooltip", "RelativeTime", "ChartLegend", "BarChart", "配色", "上传", "多系列"] }, { id: "composite", label: "复合组件", keywords: ["SearchableSelect", "DatePicker", "FilterBar"] }, { id: "state-audit", label: "状态检查", keywords: ["DateRangeFilter", "日期范围", "SegmentedControl", "Slider"] }, { id: "dialog-reference", label: "弹窗参考样例" }];
const colors = [{ name: "Canvas", token: "--surface-0" }, { name: "Surface", token: "--surface-2" }, { name: "Elevated", token: "--surface-3" }, { name: "Border", token: "--border-strong" }, { name: "Text", token: "--foreground" }, { name: "Muted", token: "--muted" }, { name: "Link", token: "--link" }, { name: "Success", token: "--success" }, { name: "Warning", token: "--warning" }, { name: "Danger", token: "--danger" }];
const rows = [{ id: "01", name: "Atlas", status: "可用", requests: 1284 }, { id: "02", name: "Cedar", status: "可用", requests: 842 }, { id: "03", name: "Orbit", status: "待处理", requests: 216 }, { id: "04", name: "Vale", status: "可用", requests: 104 }];
function Section({ id, number, title, description, children }: { id: string; number: string; title: string; description: string; children: ReactNode }) { return <section className="preview-section" id={id}><div className="preview-section-heading"><div><span className="preview-kicker">{number} / COMPONENTS</span><h2>{title}</h2><p>{description}</p></div><span className="preview-section-line"/></div><div className="preview-stack">{children}</div></section>; }
function Specimen({ title, description, children }: { title: string; description?: string; children: ReactNode }) { return <Card className="preview-specimen"><div className="preview-specimen-header"><div><h3>{title}</h3>{description && <p>{description}</p>}</div><span className="preview-specimen-dot"/></div><div className="preview-specimen-body">{children}</div></Card>; }
function ToastExample() { const toast = useToast(); return <Button variant="outline" onClick={() => toast({ title: "操作已完成", description: "这是一条本地预览通知。" })}>显示通知</Button>; }
function ConsoleLayoutExample() {
  const [selected, setSelected] = useState(false);
  return <Section id="console-layout" number="04A" title="控制台框架组件" description="参考仪表板的导航、指标卡与操作卡，数据仅为本地示例。"><Specimen title="Console layout primitives"><div className="flex flex-col gap-4"><div className="max-w-64"><ConsoleNavGroup title="示例"><ConsoleNavItem icon={<LayoutDashboard size={20}/>} current={selected} onClick={() => setSelected(!selected)}>仪表板</ConsoleNavItem></ConsoleNavGroup></div><div className="flex flex-wrap gap-3"><ConsoleMetricCard title="示例指标"><strong className="mt-auto text-[22px] font-medium">128</strong><span className="text-xs text-[color:var(--muted)]">本地预览数据</span></ConsoleMetricCard><ConsoleCard asChild className="flex min-h-[136px] min-w-[min(280px,100%)] flex-1 flex-col justify-between"><button type="button" onClick={() => setSelected(!selected)}><strong>示例操作卡</strong><span className="text-[13px] text-[color:var(--secondary)]">点击切换上方导航状态</span></button></ConsoleCard></div></div></Specimen></Section>;
}
function UsageExamples() {
  const [used, setUsed] = useState("8");
  const value = used === "" ? null : Number(used);
  const valid = value !== null && Number.isInteger(value) && value >= 0 && value <= 10;
  const [retried, setRetried] = useState(false);
  const data = [1280, 860, null, 0, 1920, 1430, 2210].map((value, index) => ({ label: "周" + "一二三四五六日"[index], value }));
  return <Section id="usage-widgets" number="05A" title="用量与反馈" description="调整并发数，查看容量变化。以下示例仅使用本地数据。">
    <div className="preview-grid">
      <Specimen title="NumberInput / Meter" description="占用达到 75% 时提醒，达到 90% 时标红。">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-5">
            <Field label="已用并发数" className="w-32" error={!valid && used ? "请输入 0 到 10 的整数" : undefined}>
              <NumberInput min={0} max={10} value={used} onChange={event => setUsed(event.currentTarget.value)} />
            </Field>
            <Meter shape="ring" label="并发占用" max={10} value={valid ? value : null} />
          </div>
          <Meter label="当前配额使用率" max={10} value={valid ? value : null} />
        </div>
      </Specimen>
      <Specimen title="BarChart / Shortcut" description="悬停查看每日数值。周三数据缺失，周四用量为零。">
        <BarChart label="示例每日用量" data={data} formatValue={v => v.toLocaleString("zh-CN") + " tokens"} />
        <div className="mt-3 flex items-center gap-2 text-xs text-secondary">
          <Shortcut keys={["←", "→"]} label="左右方向键" />切换日期
          <Shortcut keys={["Esc"]} />收起读数
        </div>
      </Specimen>
    </div>
    <Specimen title="StackedMeter / InfoTip">
      <div className="mb-3 flex items-center gap-1 text-secondary">请求统计
        <InfoTip label="关于示例请求统计">每条请求只计入一种状态，分段宽度按请求数量计算。</InfoTip>
      </div>
      <StackedMeter label="最近 100 次请求" segments={[{ label: "已完成", value: 74 }, { label: "运行中", value: 18, tone: "success" }, { label: "失败", value: 8, tone: "danger" }]} />
    </Specimen>
    <Specimen title="Banner" description="重试按钮仅切换本地示例状态。">
      <div className="flex flex-col gap-3">
        <Banner variant="warning">用量统计仅覆盖当前账户。未上报的用量显示为未知。</Banner>
        {retried
          ? <Banner variant="success" role="status" action={<Button size="sm" variant="ghost" onClick={() => setRetried(false)}>重置</Button>}>示例数据已更新</Banner>
          : <Banner variant="danger" role="group" title="用量读取失败" action={<Button size="sm" onClick={() => setRetried(true)}>重试</Button>}>上次更新的结果仍可查看。</Banner>}
      </div>
    </Specimen>
  </Section>;
}

function WorkflowExamples() {
  const [stacked, setStacked] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [message, setMessage] = useState("");
  const [now] = useState(() => Date.now());
  const series = [{key:"input",label:"输入"}, {key:"output",label:"输出"}, {key:"cache",label:"缓存读取"}];
  const points = [[720,240,180],[480,160,90],[960,340,310],[760,140,290],[1020,410,360],[520,180,140],[880,250,310]];
  return <Section id="workflows" number="05B" title="表格操作与文件选择" description="使用本地示例检查表格交互、文件校验和多系列图表。">
    <Specimen title="TableRowActions / OverflowTooltip / RelativeTime" description="聚焦截断的名称或相对时间查看详情。更多操作菜单支持键盘选择。">
      <Table aria-label="模型操作示例">
        <thead><tr><th>模型</th><th>状态</th><th>最近使用</th><th>操作</th></tr></thead>
        <tbody><tr>
          <td><OverflowTooltip className="max-w-44">Atlas · 长上下文推理模型（华东生产环境）</OverflowTooltip></td>
          <td><StatusIndicator status={enabled ? "success" : "neutral"}>{enabled ? "已启用" : "已停用"}</StatusIndicator></td>
          <td><RelativeTime value={now - 180000}/></td>
          <td><TableRowActions label="Atlas 示例操作" collapseAfter={1} actions={[
            {label:"查看", onSelect:() => setMessage("Atlas · 长上下文推理模型（华东生产环境）")},
            {label:"测试连接", disabled:true, onSelect:() => {}},
            {label:enabled ? "停用" : "启用", onSelect:() => { setEnabled(!enabled); setMessage(enabled ? "已停用示例模型" : "已启用示例模型"); }},
          ]}/></td>
        </tr></tbody>
      </Table>
      <div role="status" className="mt-2 text-xs text-secondary">{message}</div>
    </Specimen>
    <div className="preview-grid">
      <Specimen title="FileUpload / DropZone" description="支持拖放和选择文件。文件只保留在当前页面，不会发送。">
        <FileUpload label="选择示例文件" accept=".csv,.json,.txt" maxFiles={3} maxBytes={2 * 1024 * 1024}/>
      </Specimen>
      <Specimen title="ButtonGroup / ChartLegend / BarChart" description="切换分组与堆叠模式查看各系列的用量。">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <strong className="font-medium">一周用量</strong>
          <ButtonGroup joined label="图表布局">
            <Button size="sm" variant={stacked ? "secondary" : "primary"} aria-pressed={!stacked} onClick={() => setStacked(false)}>分组</Button>
            <Button size="sm" variant={stacked ? "primary" : "secondary"} aria-pressed={stacked} onClick={() => setStacked(true)}>堆叠</Button>
          </ButtonGroup>
        </div>
        <BarChart label="多系列用量示例" stacked={stacked} series={series}
          data={points.map(([input, output, cache], i) => ({label: "周" + "一二三四五六日"[i], values: {input, output, cache}}))}/>
      </Specimen>
    </div>
    <Specimen title="全局配色" description="在顶部切换主题，检查常用表面、正文、状态色与图表色。">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {["surface-1","surface-2","surface-popover","surface-sidebar","foreground","secondary","muted","link","primary-fill","fill-secondary","fill-field","border-default","success","warning","danger","focus"].map(token =>
          <div key={token} className="flex min-w-0 items-center gap-2 text-xs">
            <span className="size-7 shrink-0 rounded-lg border border-solid border-border-default" style={{backgroundColor:"var(--" + token + ")"}}/>
            <span className="[overflow-wrap:anywhere]">{token}</span>
          </div>)}
      </div>
      <div className="mt-4 grid grid-cols-8 gap-1.5">
        {Array.from({length:8}, (_,i) => <span key={i} title={"chart-" + (i+1)} className="h-6 rounded" style={{backgroundColor:"var(--chart-" + (i+1) + ")"}}/>)}
      </div>
    </Specimen>
  </Section>;
}

function DialogReferenceExample() {
  const [open, setOpen] = useState(false);
  return <Section id="dialog-reference" number="08" title="弹窗参考样例" description="仅使用本地表单内容，可检查嵌套确认与焦点恢复。"><Specimen title="Nested dialog" description="对照创建弹窗和放弃更改的确认窗。"><Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button variant="outline">打开嵌套弹窗样例</Button></DialogTrigger><DialogContent title="创建记忆存储"><Form className="preview-reference-form" onSubmit={(event) => event.preventDefault()}><Field label="名称"><Input placeholder="我的记忆存储"/></Field><Field label="描述 （可选）" hint="附加此存储后，其名称和描述会呈现在智能体的系统提示词中。"><Textarea defaultValue="你好" placeholder="此存储包含哪些内容，以及智能体应如何使用它"/></Field></Form><div className="ds-dialog-actions"><AlertDialog><AlertDialogTrigger asChild><Button variant="secondary">取消</Button></AlertDialogTrigger><AlertDialogContent title="要放弃未保存的更改吗？" description="您的更改将会丢失。"><div className="ds-dialog-actions"><AlertDialogCancel asChild><Button variant="secondary">继续编辑</Button></AlertDialogCancel><AlertDialogAction asChild><Button variant="danger" onClick={() => setOpen(false)}>放弃</Button></AlertDialogAction></div></AlertDialogContent></AlertDialog><Button disabled>创建记忆存储</Button></div></DialogContent></Dialog></Specimen></Section>;
}
function Preview() {
  const [theme, setTheme] = useState<Theme>(readPreviewTheme); const [confirm, setConfirm] = useState(false); const [command, setCommand] = useState(false); const [page, setPage] = useState(1); const [selection, setSelection] = useState(""); const [model, setModel] = useState("opus");
  useEffect(() => { applyPreviewTheme(theme); }, [theme]);
  // The preview loads lazily, after the browser's initial fragment navigation.
  useEffect(() => {
    const section = groups.find(group => "#" + group.id === window.location.hash);
    if (section) document.getElementById(section.id)?.scrollIntoView?.();
  }, []);
  return <ToastProvider><TooltipProvider delayDuration={150}><div className="preview-shell"><header className="preview-topbar"><a href="#top" className="preview-brand"><span className="preview-brand-mark">✳</span><span>Console</span><span className="preview-brand-divider"/><small>DESIGN SYSTEM</small></a><button type="button" onClick={() => setCommand(true)} className="absolute left-1/2 hidden h-7 w-[min(440px,32vw)] -translate-x-1/2 items-center gap-2 rounded-lg border-0 bg-[var(--fill-field)] px-2 !text-[length:var(--ds-text-body)] !text-[color:var(--secondary)] hover:bg-[var(--fill-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:!outline-transparent focus-visible:[box-shadow:var(--ds-focus-ring)] md:flex"><Search size={15}/><span className="flex-1 text-left">搜索预览…</span><span aria-hidden="true"><Shortcut keys={["⌘ / Ctrl", "K"]}/></span></button><div className="preview-top-actions"><span className="preview-version">组件预览 · v0.1</span><IconButton variant="ghost" label={theme === "dark" ? "切换浅色主题" : "切换深色主题"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={16}/> : <Moon size={16}/>}</IconButton></div></header>
    <div className="preview-layout"><aside className="preview-rail"><div className="preview-rail-heading">LIBRARY <span>01</span></div><nav aria-label="组件分类">{groups.map((group, i) => <a href={'#' + group.id} key={group.id}><span>{String(i + 1).padStart(2, "0")}</span>{group.label}<ArrowRight size={13}/></a>)}</nav><div className="preview-rail-note"><span className="preview-rail-note-icon"><Box size={15}/></span><div><strong>独立组件库</strong><p>用于视觉与交互验收，不连接业务数据。</p></div></div></aside>
    <main className="preview-main" id="top"><div className="preview-container"><div className="preview-intro"><Breadcrumb label="预览首页路径"><BreadcrumbItem>Design system</BreadcrumbItem><BreadcrumbItem current>组件预览</BreadcrumbItem></Breadcrumb><div className="preview-intro-title"><div><span className="preview-kicker">THE CONSOLE COLLECTION</span><h1>一致，从细节开始。</h1><p>一套为管理界面构建的基础组件。以可复用的设计语言，连接清晰的视觉与可靠的交互。</p></div><div className="preview-intro-mark" aria-hidden="true">✳</div></div><div className="preview-intro-meta"><span><span className="preview-live-dot"/> INTERACTIVE PREVIEW</span><span>LIGHT / DARK</span><span>LOCAL ONLY</span></div></div>
    <Section id="foundations" number="01" title="设计基础" description="语义色、字体与尺寸共同构成界面的视觉基线。"><Specimen title="Color tokens" description="随主题变化的语义色，而不是绑定到具体页面的颜色。"><div className="preview-swatches">{colors.map((color) => <div className="preview-swatch" key={color.name}><span style={{ background: 'var(' + color.token + ')' }}/><strong>{color.name}</strong><small>{color.token}</small></div>)}</div></Specimen><div className="preview-grid"><Specimen title="Typography" description="有节奏的层级，保持内容清晰。"><div className="preview-type-list"><div><span className="preview-type-title">Aa</span><div><strong>Title</strong><small>22 / 28 · Semibold</small></div></div><div><span className="preview-type-body">界面文字</span><div><strong>Body</strong><small>14 / 20 · Regular</small></div></div><div><span className="preview-type-caption">Aa</span><div><strong>Caption</strong><small>12 / 17 · Regular</small></div></div></div></Specimen><Specimen title="Sizing & radius" description="精细指针下默认控件为 28px，触控下为 32px。"><div className="preview-sizing"><div><span className="preview-size-box size-sm"/><small>28 px</small></div><div><span className="preview-size-box size-md"/><small>28 / 32 px</small></div><div><span className="preview-size-box size-lg"/><small>40 px</small></div><Separator orientation="vertical"/><div><span className="preview-radius-box"/><small>8 px</small></div></div></Specimen></div></Section>
    <Section id="controls" number="02" title="基础控件" description="覆盖常见状态、尺寸与键盘交互的基础构件。"><Specimen title="Button" description="主次层级、操作意图与状态。"><div className="preview-demo-stack"><div className="preview-demo-row"><Button variant="primary">Primary</Button><Button variant="secondary">Secondary</Button><Button variant="outline">Outline</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button></div><Separator/><div className="preview-demo-row"><Button size="xs">XS</Button><Button size="sm">Small</Button><Button>Default</Button><Button size="lg">Large</Button><IconButton label="添加"><Plus size={16}/></IconButton><Button leftIcon={<Plus size={14}/>}>左侧图标</Button><Button rightIcon={<ArrowRight size={14}/>}>右侧图标</Button><Button disabled>Disabled</Button><Button loading>Loading</Button></div></div></Specimen><div className="preview-grid"><Specimen title="Input & textarea" description="标签、说明、校验与禁用状态。"><Form onSubmit={(event) => event.preventDefault()}><Field label="名称" hint="为这项内容选择一个易于识别的名称。"><Input placeholder="输入名称"/></Field><Field label="描述"><Textarea placeholder="添加一些说明…"/></Field><Field label="校验状态" error="此字段不能为空" required><Input placeholder="必填项"/></Field><Input aria-label="禁用输入框" disabled placeholder="不可编辑"/></Form></Specimen><Specimen title="Selection controls" description="选择器和单选、多选与开关。"><div className="preview-demo-stack"><Field label="选择选项"><Select defaultValue="standard"><SelectTrigger><SelectValue placeholder="请选择"/></SelectTrigger><SelectContent><SelectItem value="standard">Standard</SelectItem><SelectItem value="advanced">Advanced</SelectItem><SelectItem value="disabled" disabled>Unavailable</SelectItem></SelectContent></Select></Field><label className="preview-control-label"><Checkbox defaultChecked/> 启用此选项</label><RadioGroup defaultValue="one" aria-label="单选示例" className="preview-demo-row"><label className="preview-control-label"><Radio value="one"/> 选项一</label><label className="preview-control-label"><Radio value="two"/> 选项二</label></RadioGroup><label className="preview-control-label"><Switch defaultChecked/> 接收通知</label><Separator/><div className="preview-demo-row"><Badge>Neutral</Badge><Badge variant="success">Success</Badge><Badge variant="warning">Warning</Badge><Badge variant="danger">Danger</Badge><Badge variant="info">Info</Badge></div><div className="preview-demo-row"><Spinner decorative/><span aria-hidden="true" className="preview-muted">加载中</span><SkeletonGroup label="加载示例内容" className="flex gap-2"><Skeleton className="preview-skeleton-short"/><Skeleton className="preview-skeleton-long"/></SkeletonGroup></div></div></Specimen></div></Section>
    <Section id="overlays" number="03" title="浮层与反馈" description="浮层使用统一的遮罩、层级、焦点和退出行为。"><div className="preview-grid"><Specimen title="Dialogs" description="对话框与需要明确确认的操作。"><div className="preview-demo-row"><Dialog><DialogTrigger asChild><Button variant="outline">打开 Dialog</Button></DialogTrigger><DialogContent title="编辑示例" description="这是一个独立的本地对话框。按 Escape 可关闭。"><div className="preview-dialog-content"><Field label="名称"><Input placeholder="输入名称"/></Field></div><div className="ds-dialog-actions"><DialogClose asChild><Button variant="secondary">取消</Button></DialogClose><DialogClose asChild><Button variant="primary">保存</Button></DialogClose></div></DialogContent></Dialog><AlertDialog><AlertDialogTrigger asChild><Button variant="outline">打开 AlertDialog</Button></AlertDialogTrigger><AlertDialogContent title="确认操作？" description="此示例不会修改任何真实数据。"><div className="ds-dialog-actions"><AlertDialogCancel asChild><Button variant="secondary">取消</Button></AlertDialogCancel><AlertDialogAction asChild><Button variant="danger">确认</Button></AlertDialogAction></div></AlertDialogContent></AlertDialog></div></Specimen><Specimen title="Menus & popovers" description="打开菜单、提示、弹出内容或右键菜单。"><div className="preview-demo-row"><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" rightIcon={<ChevronDown size={14}/>}>Dropdown</Button></DropdownMenuTrigger><DropdownMenuContent align="start"><DropdownMenuItem>查看详情</DropdownMenuItem><DropdownMenuItem>复制</DropdownMenuItem><DropdownMenuSeparator/><DropdownMenuItem>归档</DropdownMenuItem></DropdownMenuContent></DropdownMenu><Popover><PopoverTrigger asChild><Button variant="outline">Popover</Button></PopoverTrigger><PopoverContent aria-label="更多信息"><div className="preview-popover-copy"><strong>更多信息</strong><p>弹出内容可用于轻量设置和说明。</p></div></PopoverContent></Popover><IconButton variant="outline" label="查看提示" tooltip="这是一个提示"><CircleHelp size={15}/></IconButton><ToastExample/></div><ContextMenu><ContextMenuTrigger className="preview-context" tabIndex={0}>右键点击此区域</ContextMenuTrigger><ContextMenuContent><ContextMenuItem>复制内容</ContextMenuItem><ContextMenuItem>查看详情</ContextMenuItem></ContextMenuContent></ContextMenu></Specimen></div></Section>
    <Section id="navigation" number="04" title="布局与导航" description="用稳定的结构组织内容，保留明确的导航层级。"><div className="preview-grid"><Specimen title="Tabs & breadcrumb" description="内容分组和当前位置。"><Breadcrumb><BreadcrumbItem><a href="#top">首页</a></BreadcrumbItem><BreadcrumbItem>组件</BreadcrumbItem><BreadcrumbItem current>预览</BreadcrumbItem></Breadcrumb><div className="preview-spacer"/><Tabs defaultValue="overview"><TabsList aria-label="示例标签"><TabsTrigger value="overview">概览</TabsTrigger><TabsTrigger value="settings">设置</TabsTrigger><TabsTrigger value="disabled" disabled>不可用</TabsTrigger></TabsList><TabsContent value="overview">概览内容，使用方向键切换标签。</TabsContent><TabsContent value="settings">设置内容，仅用于组件预览。</TabsContent></Tabs></Specimen><Specimen title="Sidebar & navigation" description="可组合的导航和折叠内容。"><Sidebar><NavigationMenu aria-label="示例导航"><NavigationMenuList className="preview-nav-list"><NavigationMenuItem><NavigationMenuLink href="#navigation" active>概览</NavigationMenuLink></NavigationMenuItem><NavigationMenuItem><NavigationMenuLink href="#data">数据展示</NavigationMenuLink></NavigationMenuItem></NavigationMenuList></NavigationMenu></Sidebar><Collapsible className="preview-collapsible"><CollapsibleTrigger asChild><Button variant="ghost" rightIcon={<ChevronDown size={14}/>}>展开说明</Button></CollapsibleTrigger><CollapsibleContent className="preview-muted">这是可展开的补充内容。</CollapsibleContent></Collapsible><ScrollArea className="preview-scroll" aria-label="可滚动内容">{["Tokens", "Components", "Patterns", "Accessibility", "Guidelines"].map((item) => <div className="preview-scroll-item" key={item}>{item}</div>)}</ScrollArea></Specimen></div></Section>
    <ConsoleLayoutExample/>
    <Section id="data" number="05" title="数据展示" description="从状态提示到表格，提供一致且可阅读的信息结构。"><Specimen title="Data table" description="客户端排序与分页示例，数据仅存在于预览页面。"><DataTable label="示例请求" rows={rows} rowKey={(row) => row.id} pageSize={3} columns={[{ key: "name", header: "名称", cell: (row) => row.name, sortValue: (row) => row.name }, { key: "status", header: "状态", cell: (row) => <StatusIndicator status={row.status === "可用" ? "success" : "warning"}>{row.status}</StatusIndicator> }, { key: "requests", header: "请求数", cell: (row) => row.requests.toLocaleString(), sortValue: (row) => row.requests }]}/></Specimen><div className="preview-grid"><Specimen title="Table, avatar & status" description="简单表格与状态组合。"><Table><thead><tr><th>成员</th><th>状态</th></tr></thead><tbody><tr><td><span className="preview-person"><Avatar alt="示例成员" fallback="AC"/> Alex Chen</span></td><td><StatusIndicator status="success">已启用</StatusIndicator></td></tr><tr><td>Example</td><td><StatusIndicator status="danger">已停用</StatusIndicator></td></tr></tbody></Table><Pagination label="基础表格分页" page={page} totalPages={3} onPageChange={setPage}/></Specimen><Specimen title="Empty state & code" description="为无内容和技术信息提供清晰的呈现。"><EmptyState icon={<FileCode2 size={22}/>} title="暂无内容" description="创建内容后将在这里显示。" action={<Button size="sm" variant="outline">了解更多</Button>}/><CodeBlock language="TypeScript" code={'const theme = "dark";'}/></Specimen></div></Section>
    <UsageExamples/>
    <WorkflowExamples/>
    <Section id="composite" number="06" title="复合组件" description="由基础构件组合而成，覆盖常见的筛选、搜索和确认场景。"><div className="preview-grid"><Specimen title="Search & filters" description="组合搜索、筛选和日期输入。"><FilterBar><SearchInput aria-label="搜索" placeholder="搜索内容"/><SearchableSelect label="筛选类型" value={selection} onValueChange={setSelection} options={[{ value: "all", label: "全部类型" }, { value: "active", label: "已启用" }, { value: "draft", label: "草稿" }]}/><DatePicker aria-label="选择日期"/></FilterBar><div className="mt-4 max-w-[320px]"><p className="mb-2 text-sm">模型搜索示例</p><SearchableSelect label="选择模型" searchPlaceholder="搜索模型" value={model} onValueChange={setModel} options={[{ value: "fable", label: "claude-fable-5-2", description: "新一代智能，可应对知识工作和编程难题" }, { value: "haiku", label: "claude-haiku-5-5", description: "日常任务的快速模型" }, { value: "sonnet", label: "claude-sonnet-5-5", description: "适合日常使用的智能高效模型" }, { value: "opus", label: "claude-opus-5-5", description: "适用于复杂挑战的强大模型" }, { value: "unavailable", label: "不可用模型", description: "禁用状态示例", disabled: true }]}/></div><p className="preview-muted">示例仅用于预览；不连接真实模型。</p></Specimen><Specimen title="Command & confirmation" description="搜索仅导航到本地组件预览，支持 ⌘/Ctrl + K。"><div className="preview-demo-row"><Button variant="outline" leftIcon={<Search size={14}/>} onClick={() => setCommand(true)}>打开命令菜单</Button><Button variant="outline" onClick={() => setConfirm(true)}>确认对话框</Button></div><Command open={command} onOpenChange={setCommand} label="全局搜索" placeholder="搜索页面、组件" shortcut><CommandGroup heading="页面">{groups.map((group) => <CommandItem key={group.id} value={group.id} keywords={[group.label, ...(group.keywords ?? [])]} icon={<Box size={16}/>} onSelect={() => { setCommand(false); window.location.hash = group.id; }}>{group.label}</CommandItem>)}</CommandGroup><CommandGroup heading="组件"><CommandItem value="selection-controls" keywords={["搜索", "选择器"]} icon={<Search size={16}/>} onSelect={() => { setCommand(false); window.location.hash = "composite"; }}>搜索与选择器</CommandItem><CommandItem value="dialogs" keywords={["弹窗", "确认"]} icon={<FileCode2 size={16}/>} onSelect={() => { setCommand(false); window.location.hash = "dialog-reference"; }}>弹窗参考样例</CommandItem></CommandGroup></Command><ConfirmationDialog open={confirm} onOpenChange={setConfirm} title="确认继续？" description="此操作仅用于展示确认组件，不会修改数据。" confirmLabel="继续" onConfirm={() => {}}/></Specimen></div></Section>
    <StateAudit/><DialogReferenceExample/>
    <footer className="preview-footer"><span>CONSOLE DESIGN SYSTEM</span><span>独立组件预览 · LOCAL ONLY</span></footer></div></main></div></div></TooltipProvider></ToastProvider>;
}
export default Preview;
