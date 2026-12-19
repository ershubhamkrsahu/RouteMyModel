import {
  ArrowUpRight,
  BarChart3,
  Box,
  Building2,
  Check,
  Globe,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MoreHorizontal,
  Palette,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react";

export type IconName =
  | "settings"
  | "menu"
  | "close"
  | "sidebar"
  | "disconnect"
  | "more"
  | "check"
  | "overview"
  | "models"
  | "playground"
  | "usage"
  | "keys"
  | "workspace"
  | "theme"
  | "plus"
  | "search"
  | "upload"
  | "refresh"
  | "trash"
  | "lock"
  | "globe"
  | "arrow";

const ICONS = {
  settings: Settings,
  menu: Menu,
  close: X,
  sidebar: PanelLeft,
  disconnect: LogOut,
  more: MoreHorizontal,
  check: Check,
  overview: LayoutGrid,
  models: Box,
  playground: Terminal,
  usage: BarChart3,
  keys: KeyRound,
  workspace: Building2,
  theme: Palette,
  plus: Plus,
  search: Search,
  upload: Upload,
  refresh: RefreshCw,
  trash: Trash2,
  lock: Lock,
  globe: Globe,
  arrow: ArrowUpRight,
} as const;

export default function Icon({
  name,
  size = 16,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const Component = ICONS[name];
  return (
    <Component
      aria-hidden="true"
      width={size}
      height={size}
      className={className}
    />
  );
}
