import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Users,
  Eye,
  Heart,
  MousePointer2,
  Video,
  Image as ImageIcon,
  Repeat2,
  Share2,
  MessageCircle,
  BarChart3,
  Smartphone,
  Monitor,
  Tablet,
  Globe,
  Clock,
  Zap,
  Target,
  Film,
  PlayCircle,
  Activity,
  ChevronDown,
  ChevronUp,
  Info,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// ──────────────────────────────────────────────────────────────────
// Tiny sparkline component (pure SVG, no deps)
// ──────────────────────────────────────────────────────────────────
function Sparkline({ data = [], color = '#059669', fill = true, height = 40, width = 100 }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - ((v - min) / range) * height;
    return `${x},${y}`;
  });
  const polyline = pts.join(' ');
  const fillPath = `M0,${height} L${pts[0]} L${polyline.split(' ').slice(1).join(' L')} L${width},${height} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" width={width} height={height} style={{ overflow: 'visible' }}>
      {fill && (
        <path d={fillPath} fill={color} fillOpacity="0.12" />
      )}
      <polyline points={polyline} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* Endpoint dot */}
      <circle cx={width} cy={pts[pts.length - 1].split(',')[1]} r="3" fill={color} />
    </svg>
  );
}

// ──────────────────────────────────────────────────────────────────
// MiniBarChart for content format blocks
// ──────────────────────────────────────────────────────────────────
function MiniBarChart({ values = [], color = '#059669' }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-0.5 h-8">
      {values.map((v, i) => {
        const isCurrent = i === values.length - 1;
        const h = Math.round((v / max) * 100);
        return (
          <div key={i} className="flex-1 rounded-sm transition-all" style={{ height: `${h}%`, backgroundColor: isCurrent ? color : `${color}33` }} />
        );
      })}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Funnel Bar
// ──────────────────────────────────────────────────────────────────
function FunnelBar({ label, value, maxValue, pct, dropPct, color, isLast }) {
  const w = maxValue > 0 ? (value / maxValue) * 100 : 0;
  return (
    <div className="relative">
      <div
        className="relative flex items-center h-11 rounded-lg overflow-hidden text-white text-xs font-bold transition-all duration-700"
        style={{ width: `${Math.max(w, 18)}%`, background: color }}
      >
        <span className="px-4 truncate">{label}</span>
        <span className="ml-auto px-4 font-black text-sm tabular-nums">{typeof value === 'number' ? value.toLocaleString() : value}</span>
      </div>
      {!isLast && dropPct !== undefined && (
        <div className="flex items-center gap-1.5 mt-1 mb-1 pl-4">
          <ArrowDownRight size={12} className="text-slate-400" />
          <span className="text-[10px] font-bold text-slate-400">↓ {dropPct}% drop-off to next stage</span>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Section Header
// ──────────────────────────────────────────────────────────────────
function SectionHeader({ icon: Icon, title, subtitle, badge }) {
  return (
    <div className="flex items-start justify-between mb-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
          <Icon size={20} />
        </div>
        <div>
          <h2 className="text-xl font-black text-slate-900 leading-tight">{title}</h2>
          {subtitle && <p className="text-sm text-slate-400 font-medium mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {badge && (
        <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black uppercase tracking-widest border border-emerald-100">
          {badge}
        </span>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// KPI Metric Card with sparkline
// ──────────────────────────────────────────────────────────────────
function MetricCard({ label, value, trend, trendLabel, sparkData, icon: Icon, iconColor = 'emerald', accent, wide }) {
  const isPositive = trend >= 0;
  const colorMap = {
    emerald: { bg: 'bg-emerald-50', text: 'text-emerald-600', sparkColor: '#059669' },
    blue: { bg: 'bg-blue-50', text: 'text-blue-600', sparkColor: '#3b82f6' },
    violet: { bg: 'bg-violet-50', text: 'text-violet-600', sparkColor: '#7c3aed' },
    amber: { bg: 'bg-amber-50', text: 'text-amber-600', sparkColor: '#f59e0b' },
    rose: { bg: 'bg-rose-50', text: 'text-rose-600', sparkColor: '#e11d48' },
  };
  const c = colorMap[iconColor] || colorMap.emerald;

  return (
    <div className={cn(
      "bg-white rounded-2xl border border-slate-100 p-6 hover:border-emerald-100 hover:shadow-lg hover:shadow-emerald-50/80 transition-all duration-300 group relative overflow-hidden",
      wide && "col-span-2"
    )}>
      {/* BG tint */}
      <div className={cn("absolute top-0 right-0 w-24 h-24 rounded-full opacity-0 group-hover:opacity-30 transition-opacity duration-500 -translate-y-8 translate-x-8", c.bg)} />

      <div className="flex items-start justify-between mb-3">
        <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110", c.bg, c.text)}>
          <Icon size={18} />
        </div>
        <div className={cn("flex items-center gap-1 text-[11px] font-black rounded-full px-2 py-0.5", isPositive ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
          {isPositive ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
          {isPositive ? '+' : ''}{trend}{typeof trend === 'number' && '%'}
        </div>
      </div>

      <div className="mb-3">
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</p>
        <p className="text-3xl font-black text-slate-900 leading-none">{value}</p>
        {trendLabel && <p className="text-[11px] text-slate-400 font-medium mt-1">{trendLabel}</p>}
      </div>

      {sparkData && (
        <div className="mt-2">
          <Sparkline data={sparkData} color={c.sparkColor} height={36} width={180} />
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Content Format Card
// ──────────────────────────────────────────────────────────────────
function ContentFormatCard({ type, icon: Icon, reach, trendPct, barData }) {
  const isPositive = trendPct >= 0;
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 hover:border-emerald-100 hover:shadow-md transition-all group">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-slate-50 text-slate-500 flex items-center justify-center group-hover:bg-emerald-50 group-hover:text-emerald-600 transition-colors">
            <Icon size={16} />
          </div>
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{type}</span>
        </div>
        <span className={cn("text-[11px] font-black", isPositive ? 'text-emerald-600' : 'text-rose-600')}>
          {isPositive ? '↗' : '↘'} {isPositive ? '+' : ''}{trendPct}%
        </span>
      </div>
      <p className="text-2xl font-black text-slate-900 mb-3">{reach}</p>
      <p className="text-[10px] text-slate-400 font-medium mb-3">Total Reach</p>
      <MiniBarChart values={barData} color="#059669" />
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Best Posts Table Row
// ──────────────────────────────────────────────────────────────────
function PostRow({ post }) {
  const typeColors = {
    REEL: 'bg-violet-50 text-violet-700 border-violet-100',
    VIDEO: 'bg-blue-50 text-blue-700 border-blue-100',
    IMAGE: 'bg-amber-50 text-amber-700 border-amber-100',
    CAROUSEL: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    STORY: 'bg-pink-50 text-pink-700 border-pink-100',
  };
  return (
    <tr className="group hover:bg-slate-50/80 transition-colors border-b border-slate-50 last:border-0">
      <td className="py-3.5 px-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-600 shrink-0 flex items-center justify-center text-white">
            {post.type === 'VIDEO' || post.type === 'REEL' ? <Film size={14} /> : <ImageIcon size={14} />}
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 leading-tight line-clamp-1">{post.title}</p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5">{post.date} • {post.distribution}</p>
          </div>
        </div>
      </td>
      <td className="py-3.5 px-3">
        <span className={cn("px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border", typeColors[post.type] || 'bg-slate-50 text-slate-500 border-slate-100')}>
          {post.type}
        </span>
      </td>
      <td className="py-3.5 px-3 text-sm font-bold text-slate-700 tabular-nums">{post.reach?.toLocaleString()}</td>
      <td className="py-3.5 px-3 text-sm font-bold text-slate-700 tabular-nums">{post.engagement}</td>
      <td className="py-3.5 px-3 text-sm font-bold text-slate-700 tabular-nums">{post.saves?.toLocaleString()}</td>
      <td className="py-3.5 px-3 text-sm font-bold text-slate-700 tabular-nums">{post.shares?.toLocaleString()}</td>
      <td className="py-3.5 px-3">
        <span className={cn("text-sm font-black", parseFloat(post.ctr) > 2 ? 'text-emerald-600' : 'text-slate-500')}>{post.ctr}%</span>
      </td>
      {post.watchTime && (
        <td className="py-3.5 px-3 text-sm font-bold text-slate-500">{post.watchTime}</td>
      )}
    </tr>
  );
}

// ──────────────────────────────────────────────────────────────────
// Audience Retention SVG Curve
// ──────────────────────────────────────────────────────────────────
function RetentionCurve({ currentData, prevData }) {
  const H = 160, W = 600;
  const toPath = (data) => {
    if (!data || !data.length) return '';
    return data.map((v, i) => {
      const x = (i / (data.length - 1)) * W;
      const y = H - (v / 100) * H;
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    }).join(' ');
  };
  const curr = toPath(currentData);
  const prev = toPath(prevData);
  const fillPath = currentData ? currentData.map((v, i) => {
    const x = (i / (currentData.length - 1)) * W;
    const y = H - (v / 100) * H;
    return `${i === 0 ? 'M' : 'L'}${x},${y}`;
  }).join(' ') + ` L${W},${H} L0,${H} Z` : '';

  const yTicks = [0, 25, 50, 75, 100];
  const xLabels = ['0:00', '0:05', '0:10', '0:15', '0:20', '0:25', '0:30+'];

  return (
    <div className="relative w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H + 30}`} className="w-full" style={{ minWidth: '300px' }}>
        {/* Grid */}
        {yTicks.map(t => {
          const y = H - (t / 100) * H;
          return (
            <g key={t}>
              <line x1={0} y1={y} x2={W} y2={y} stroke="#f1f5f9" strokeWidth="1" />
              <text x={-8} y={y + 4} fontSize="9" fill="#94a3b8" textAnchor="end">{t}%</text>
            </g>
          );
        })}
        {/* Previous period */}
        {prev && <path d={prev} fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="5 4" />}
        {/* Fill */}
        {fillPath && <path d={fillPath} fill="url(#gradFill)" fillOpacity="0.2" />}
        {/* Current line */}
        {curr && <path d={curr} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" />}
        {/* Drop-off marker */}
        {currentData && currentData.length > 4 && (() => {
          const dropIdx = 4;
          const x = (dropIdx / (currentData.length - 1)) * W;
          const y = H - (currentData[dropIdx] / 100) * H;
          return (
            <g>
              <circle cx={x} cy={y} r="5" fill="#e11d48" />
              <text x={x + 8} y={y - 6} fontSize="8" fill="#e11d48" fontWeight="bold">SIGNIFICANT DROP-OFF</text>
            </g>
          );
        })()}
        {/* X labels */}
        {xLabels.map((l, i) => {
          const x = (i / (xLabels.length - 1)) * W;
          return <text key={l} x={x} y={H + 20} fontSize="9" fill="#94a3b8" textAnchor="middle">{l}</text>;
        })}
        <defs>
          <linearGradient id="gradFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.02" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Engagement Heatmap
// ──────────────────────────────────────────────────────────────────
function EngagementHeatmap({ data }) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hours = ['12AM', '4AM', '8AM', '12PM', '4PM', '8PM', '12AM'];
  const max = Math.max(...(data || []).flat(), 1);

  const getColor = (v) => {
    if (!v) return 'bg-slate-50';
    const ratio = v / max;
    if (ratio > 0.8) return 'bg-emerald-600';
    if (ratio > 0.6) return 'bg-emerald-400';
    if (ratio > 0.4) return 'bg-emerald-300';
    if (ratio > 0.2) return 'bg-emerald-200';
    return 'bg-emerald-100';
  };

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[360px]">
        {/* Hour labels */}
        <div className="flex items-center mb-1 pl-10">
          {hours.map((h, i) => (
            <div key={i} className="flex-1 text-[9px] font-bold text-slate-400 text-center">{h}</div>
          ))}
        </div>
        {/* Rows */}
        {days.map((day, di) => (
          <div key={day} className="flex items-center gap-1 mb-1">
            <span className="w-9 text-[10px] font-bold text-slate-400 text-right pr-1">{day}</span>
            {(data?.[di] || Array(6).fill(0)).map((v, hi) => (
              <div
                key={hi}
                className={cn("flex-1 h-7 rounded transition-all cursor-default hover:opacity-80", getColor(v))}
                title={`${day} ${hours[hi]}: intensity ${v}`}
              />
            ))}
          </div>
        ))}
        {/* Legend */}
        <div className="flex items-center gap-2 mt-3 justify-end">
          <span className="text-[9px] font-bold text-slate-400">Less active</span>
          {['bg-slate-50', 'bg-emerald-100', 'bg-emerald-200', 'bg-emerald-300', 'bg-emerald-400', 'bg-emerald-600'].map((c, i) => (
            <div key={i} className={cn("w-5 h-4 rounded", c, i > 0 && "border border-white")} />
          ))}
          <span className="text-[9px] font-bold text-slate-400">Most active</span>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Age Group Bar Chart
// ──────────────────────────────────────────────────────────────────
function AgeBarChart({ data }) {
  const maxReach = Math.max(...(data || []).map(d => d.reach), 1);
  const maxFans = Math.max(...(data || []).map(d => d.fans || 0), 1);
  return (
    <div className="space-y-2">
      {(data || []).map((d, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="text-[10px] font-black text-slate-400 w-10 shrink-0">{d.age}</span>
          <div className="flex-1 flex flex-col gap-0.5">
            <div className="h-5 bg-slate-50 rounded-md overflow-hidden relative">
              <div className="h-full rounded-md transition-all duration-700" style={{ width: `${(d.reach / maxReach) * 100}%`, backgroundColor: '#059669' }} />
              <div className="absolute inset-0 flex items-center px-2">
                <span className="text-[9px] font-black text-white">{d.reach}%</span>
              </div>
            </div>
            {d.fans !== undefined && (
              <div className="h-3 bg-slate-50 rounded-md overflow-hidden">
                <div className="h-full rounded-md bg-emerald-200 transition-all duration-700" style={{ width: `${(d.fans / maxFans) * 100}%` }} />
              </div>
            )}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-4 pt-1">
        <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-sm bg-emerald-600" /><span className="text-[10px] font-bold text-slate-500">Reach</span></div>
        <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-sm bg-emerald-200" /><span className="text-[10px] font-bold text-slate-500">Page Fans</span></div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Location bar
// ──────────────────────────────────────────────────────────────────
function LocationBar({ country, pct }) {
  return (
    <div className="flex items-center gap-3 group">
      <span className="text-sm font-bold text-slate-700 w-32 shrink-0">{country}</span>
      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-sm font-bold text-slate-500 w-12 text-right tabular-nums">{pct}%</span>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Donut Chart
// ──────────────────────────────────────────────────────────────────
function DonutChart({ items }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  let cumulative = 0;
  const R = 50, CX = 60, CY = 60, strokeW = 16;
  const circumference = 2 * Math.PI * R;

  return (
    <div className="flex items-center gap-6">
      <svg width={120} height={120} viewBox="0 0 120 120">
        {items.map((item, i) => {
          const frac = item.value / total;
          const dash = frac * circumference;
          const offset = -cumulative * circumference;
          cumulative += frac;
          return (
            <circle
              key={i}
              cx={CX} cy={CY} r={R}
              fill="none"
              stroke={item.color}
              strokeWidth={strokeW}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={offset - circumference * 0.25}
              strokeLinecap="butt"
            />
          );
        })}
        <text x={CX} y={CY - 4} textAnchor="middle" fontSize="14" fontWeight="900" fill="#1e293b">{total}%</text>
        <text x={CX} y={CY + 12} textAnchor="middle" fontSize="8" fill="#94a3b8" fontWeight="700">TOTAL</text>
      </svg>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
            <span className="text-sm font-medium text-slate-700">{item.label}</span>
            <span className="text-sm font-black text-slate-900 ml-auto pl-4">{item.value}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// "What to do next" Insight Card
// ──────────────────────────────────────────────────────────────────
function InsightCard({ type, icon: Icon, title, body, action }) {
  const typeStyles = {
    success: 'border-emerald-100 bg-emerald-50/30',
    warning: 'border-amber-100 bg-amber-50/30',
    info: 'border-blue-100 bg-blue-50/30',
    tip: 'border-violet-100 bg-violet-50/30',
  };
  const iconStyles = {
    success: 'bg-emerald-100 text-emerald-600',
    warning: 'bg-amber-100 text-amber-600',
    info: 'bg-blue-100 text-blue-600',
    tip: 'bg-violet-100 text-violet-600',
  };
  return (
    <div className={cn("rounded-2xl border p-5", typeStyles[type] || typeStyles.info)}>
      <div className="flex items-start gap-3">
        <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0", iconStyles[type])}>
          <Icon size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-black text-slate-900">{title}</p>
          <p className="text-xs text-slate-500 font-medium mt-0.5 leading-relaxed">{body}</p>
          {action && <p className="text-xs font-black text-emerald-600 mt-2 uppercase tracking-wider">{action}</p>}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ──────────────────────────────────────────────────────────────────
export default function FacebookPerformanceDashboard({ metrics }) {
  const [activeSection, setActiveSection] = useState('executive');

  // ── Build display data from metrics or use rich mock data ──────
  const data = useMemo(() => buildDashboardData(metrics), [metrics]);

  const sections = [
    { id: 'executive', label: 'Executive Summary', icon: BarChart3 },
    { id: 'content', label: 'Content Performance', icon: ImageIcon },
    { id: 'audience', label: 'Audience Insights', icon: Users },
    { id: 'video', label: 'Video Analytics', icon: Video },
  ];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Section Tab Nav */}
      <div className="flex gap-1 bg-slate-100/60 p-1 rounded-2xl overflow-x-auto no-scrollbar">
        {sections.map(s => (
          <button
            key={s.id}
            id={`fb-perf-tab-${s.id}`}
            onClick={() => setActiveSection(s.id)}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap",
              activeSection === s.id
                ? "bg-white text-emerald-700 shadow-sm border border-emerald-100/80"
                : "text-slate-500 hover:text-slate-700"
            )}
          >
            <s.icon size={14} />
            {s.label}
          </button>
        ))}
      </div>

      {/* ── EXECUTIVE SUMMARY ─────────────────────────────────── */}
      {activeSection === 'executive' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader
            icon={BarChart3}
            title="Executive Summary"
            subtitle={`Performance overview · ${data.dateRange}`}
            badge="Live Data"
          />

          {/* KPI Grid */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <MetricCard label="Total Reach" value={data.kpi.reach.value} trend={data.kpi.reach.trend} trendLabel="vs previous period" sparkData={data.kpi.reach.spark} icon={Eye} iconColor="blue" />
            <MetricCard label="Engagement Rate" value={data.kpi.engagementRate.value} trend={data.kpi.engagementRate.trend} trendLabel="reactions + comments + shares" sparkData={data.kpi.engagementRate.spark} icon={Heart} iconColor={data.kpi.engagementRate.trend >= 0 ? 'emerald' : 'rose'} />
            <MetricCard label="Follower Growth" value={data.kpi.followerGrowth.value} trend={data.kpi.followerGrowth.trend} trendLabel="net new followers" sparkData={data.kpi.followerGrowth.spark} icon={Users} iconColor="violet" />
            <MetricCard label="Link Clicks" value={data.kpi.linkClicks.value} trend={data.kpi.linkClicks.trend} trendLabel="website & external CTR" sparkData={data.kpi.linkClicks.spark} icon={MousePointer2} iconColor="amber" />
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <MetricCard label="Total Leads" value={data.kpi.leads.value} trend={data.kpi.leads.trend} trendLabel="form fills & DMs" sparkData={data.kpi.leads.spark} icon={Target} iconColor="emerald" />
            <MetricCard label="Avg Video Retention" value={data.kpi.videoRetention.value} trend={data.kpi.videoRetention.trend} trendLabel={`${data.kpi.videoRetention.totalMins} total watch mins`} sparkData={data.kpi.videoRetention.spark} icon={Video} iconColor="blue" wide />
          </div>

          {/* Conversion Funnel */}
          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <SectionHeader icon={Activity} title="Conversion Funnel" subtitle="Efficiency from awareness to acquisition" />
            <div className="space-y-1 mt-2">
              {data.funnel.map((stage, i) => (
                <FunnelBar
                  key={i}
                  label={stage.label}
                  value={stage.value}
                  maxValue={data.funnel[0].value}
                  dropPct={stage.dropPct}
                  color={`hsl(${160 - i * 20}, ${60 - i * 5}%, ${40 + i * 8}%)`}
                  isLast={i === data.funnel.length - 1}
                />
              ))}
            </div>
            <div className="mt-6 grid grid-cols-3 gap-4 pt-6 border-t border-slate-50">
              <div className="text-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Awareness→Action</p>
                <p className="text-2xl font-black text-slate-900 mt-1">{data.funnelStats.conversionRate}%</p>
              </div>
              <div className="text-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Avg Cost Per Lead</p>
                <p className="text-2xl font-black text-slate-900 mt-1">{data.funnelStats.cpl}</p>
              </div>
              <div className="text-center">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Lead→Sale Rate</p>
                <p className="text-2xl font-black text-slate-900 mt-1">{data.funnelStats.leadSaleRate}%</p>
              </div>
            </div>
          </div>

          {/* What to do next */}
          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <SectionHeader icon={Zap} title="Strategic Insights" subtitle="AI-generated action items based on this period's data" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {data.insights.map((ins, i) => <InsightCard key={i} {...ins} />)}
            </div>
          </div>
        </div>
      )}

      {/* ── CONTENT PERFORMANCE ───────────────────────────────── */}
      {activeSection === 'content' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader icon={ImageIcon} title="Content Performance" subtitle="Cross-format analysis of your Facebook content" />

          {/* Format Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {data.formats.map((f, i) => (
              <ContentFormatCard key={i} {...f} />
            ))}
          </div>

          {/* Best Performing Posts */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-50">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900">Best Performing Posts</h3>
                  <p className="text-xs text-slate-400 font-medium mt-0.5">Top posts ranked by reach & engagement</p>
                </div>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Showing {data.posts.length} posts</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/60">
                    <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Post</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Type</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Reach</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Engage</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Saves</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Shares</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">CTR</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Watch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {data.posts.map((p, i) => <PostRow key={i} post={p} />)}
                </tbody>
              </table>
            </div>
          </div>

          {/* Posting Frequency & Best Times */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Posting Frequency</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">Posts published per week this period</p>
              <div className="flex items-end gap-2 h-28">
                {data.postingFrequency.map((d, i) => {
                  const max = Math.max(...data.postingFrequency.map(x => x.count), 1);
                  const h = (d.count / max) * 100;
                  return (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1 group">
                      <div className="w-full rounded-md bg-emerald-100 group-hover:bg-emerald-500 transition-colors" style={{ height: `${h}%` }} />
                      <span className="text-[9px] font-black text-slate-400">{d.week}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Best Times to Post</h3>
              <p className="text-xs text-slate-400 font-medium mb-4">When your audience is most active</p>
              <div className="space-y-3">
                {data.bestTimes.map((t, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="text-[10px] font-black text-slate-500 w-16">{t.slot}</span>
                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${t.pct}%` }} />
                    </div>
                    <span className="text-[10px] font-black text-emerald-600 w-8 text-right">{t.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── AUDIENCE INSIGHTS ─────────────────────────────────── */}
      {activeSection === 'audience' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader icon={Users} title="Audience Insights" subtitle="Real-time breakdown of your Facebook community demographics & behaviours" />

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Age Distribution */}
            <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Age Group Distribution</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">Reach percentage by age bracket</p>
              <AgeBarChart data={data.ageGroups} />
            </div>

            {/* Gender Split */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Gender Split</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">Audience composition</p>
              <DonutChart items={data.genderSplit} />
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            {/* Top Locations */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Top Locations</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">By audience percentage</p>
              <div className="space-y-3">
                {data.topLocations.map((l, i) => <LocationBar key={i} country={l.country} pct={l.pct} />)}
              </div>
            </div>

            {/* Device Usage */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Device Usage</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">How your audience accesses content</p>
              <div className="space-y-4">
                {data.devices.map((d, i) => {
                  const DevIcon = d.icon;
                  return (
                    <div key={i} className="flex items-center gap-4 p-4 rounded-xl bg-slate-50/60 hover:bg-emerald-50/30 transition-colors">
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-100 flex items-center justify-center text-slate-500 shadow-sm">
                        <DevIcon size={18} />
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between mb-1">
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{d.type}</span>
                          <span className="text-sm font-black text-slate-900">{d.pct}%</span>
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${d.pct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Audience Growth */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Page Growth</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">New followers over time</p>
              <div className="h-28">
                <Sparkline data={data.audienceGrowth} color="#059669" fill height={112} width={300} />
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-50">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total Fans</p>
                  <p className="text-xl font-black text-slate-900">{data.fanStats.total}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Net New</p>
                  <p className="text-xl font-black text-emerald-600">+{data.fanStats.netNew}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Engagement by Day Heatmap */}
          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <h3 className="font-black text-slate-900 mb-1">Peak Engagement Heatmap</h3>
            <p className="text-xs text-slate-400 font-medium mb-5">Audience activity based on engagement frequency by day & time</p>
            <EngagementHeatmap data={data.heatmap} />
          </div>
        </div>
      )}

      {/* ── VIDEO ANALYTICS ───────────────────────────────────── */}
      {activeSection === 'video' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader icon={Video} title="Video Analytics" subtitle="Deep-dive into your video & Reels performance" />

          {/* Hook Quality Analysis */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="font-black text-slate-900">Hook Quality Analysis</h3>
                  <p className="text-xs text-slate-400 font-medium mt-0.5">3s vs 15s Retention</p>
                </div>
                <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black border border-emerald-100">
                  Benchmark: +12%
                </span>
              </div>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">3-Second Stop Ratio</p>
                  <p className="text-4xl font-black text-slate-900">{data.video.stopRatio}%</p>
                  <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${data.video.stopRatio}%` }} />
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium mt-2">Target: 60%+ for winning creative</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">15-Second Hold Rate</p>
                  <p className="text-4xl font-black text-slate-900">{data.video.holdRate}%</p>
                  <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-400 rounded-full" style={{ width: `${data.video.holdRate}%` }} />
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium mt-2">Drop-off: {data.video.dropOff}% loss between 3s-15s</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Avg Watch Time</p>
                <div className="flex items-end justify-between mt-1">
                  <p className="text-3xl font-black text-slate-900">{data.video.avgWatchTime}</p>
                  <span className={cn("text-[11px] font-black", data.video.watchTimeDelta < 0 ? 'text-rose-600' : 'text-emerald-600')}>
                    {data.video.watchTimeDelta > 0 ? '+' : ''}{data.video.watchTimeDelta}s
                  </span>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Completion Rate</p>
                <div className="flex items-end justify-between mt-1">
                  <p className="text-3xl font-black text-slate-900">{data.video.completionRate}%</p>
                  <span className="text-[11px] font-black text-emerald-600">+{data.video.completionDelta}%</span>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Replays</p>
                <div className="flex items-end justify-between mt-1">
                  <p className="text-3xl font-black text-slate-900">{data.video.replays.toLocaleString()}</p>
                  <span className="text-[11px] font-black text-emerald-600">+{data.video.replaysDelta}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Audience Retention Curve */}
          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="font-black text-slate-900">Audience Retention Curve</h3>
                <p className="text-xs text-slate-400 font-medium mt-0.5">Aggregated retention for Top 5 Reels (Last 28 Days)</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2"><div className="w-3 h-0.5 bg-emerald-600" /><span className="text-[10px] font-bold text-slate-500">Current</span></div>
                <div className="flex items-center gap-2"><div className="w-3 h-0.5 bg-slate-300 border-dashed" style={{ borderTop: '2px dashed #cbd5e1', height: 0 }} /><span className="text-[10px] font-bold text-slate-500">Previous</span></div>
              </div>
            </div>
            <RetentionCurve currentData={data.video.retentionCurve} prevData={data.video.prevRetentionCurve} />
          </div>

          {/* Heatmap + Top Creative */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Peak Engagement Heatmap</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">Audience active times based on video replay frequency</p>
              <EngagementHeatmap data={data.heatmap} />
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-5">Highest Retention Creative</h3>
              <div className="space-y-4">
                {data.video.topCreatives.map((c, i) => (
                  <div key={i} className="flex items-center gap-4 p-4 rounded-xl bg-slate-50/60 hover:bg-emerald-50/20 transition-colors group">
                    <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center text-white shrink-0">
                      <PlayCircle size={22} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black text-slate-900 truncate">{c.name}</p>
                      <p className="text-[10px] text-slate-400 font-medium mt-0.5">{c.uploaded} • {c.type}</p>
                      <div className="flex items-center gap-4 mt-2">
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Retention</p>
                          <p className="text-sm font-black text-emerald-600">{c.retention}%</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">CTR</p>
                          <p className="text-sm font-black text-emerald-600">{c.ctr}%</p>
                        </div>
                      </div>
                    </div>
                    <div className="text-[10px] font-black text-slate-300 group-hover:text-emerald-500 transition-colors">
                      #{i + 1}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// DATA BUILDER — maps real API data if available, falls back to rich mock
// ──────────────────────────────────────────────────────────────────
function buildDashboardData(metrics) {
  const hasSummary = metrics && metrics.summary;
  const summary = hasSummary ? metrics.summary : {};
  const chartData = (metrics && metrics.chartData) ? metrics.chartData : [];

  const reachSpark = chartData.length ? chartData.map(d => d.reach) : [120, 145, 130, 162, 155, 178, 195, 210, 198, 224, 248, 265, 280, 312];
  const engSpark = chartData.length ? chartData.map(d => d.engagement) : [42, 38, 55, 61, 58, 72, 80, 77, 88, 95, 91, 102, 110, 118];

  return {
    dateRange: 'May 1 – May 28, 2026',

    kpi: {
      reach: {
        value: hasSummary ? (summary.reach >= 1e6 ? `${(summary.reach / 1e6).toFixed(2)}M` : summary.reach?.toLocaleString()) : '1.24M',
        trend: 12.4,
        spark: reachSpark,
      },
      engagementRate: {
        value: hasSummary ? `${((summary.engagement / summary.reach) * 100).toFixed(1)}%` : '4.2%',
        trend: -0.8,
        spark: engSpark,
      },
      followerGrowth: {
        value: '+842',
        trend: 5.2,
        spark: [10, 18, 22, 30, 25, 38, 45, 42, 55, 60, 58, 72, 65, 80],
      },
      linkClicks: {
        value: hasSummary ? (summary.conversion >= 1e3 ? `${(summary.conversion / 1e3).toFixed(1)}k` : summary.conversion?.toLocaleString()) : '42.8k',
        trend: 18.2,
        spark: [800, 950, 1100, 1050, 1280, 1400, 1350, 1520, 1650, 1480, 1710, 1880, 1950, 2100],
      },
      leads: {
        value: '1,124',
        trend: 2.1,
        spark: [40, 55, 48, 72, 65, 80, 88, 76, 95, 102, 98, 115, 108, 124],
      },
      videoRetention: {
        value: '48s',
        trend: 31,
        totalMins: '2.4M',
        spark: [30, 35, 32, 38, 42, 45, 40, 48, 52, 50, 55, 58, 54, 62],
      },
    },

    funnel: [
      { label: 'Reach', value: 1240000, dropPct: 14.2 },
      { label: 'Engagement', value: 176080, dropPct: 24.3 },
      { label: 'Link Clicks', value: 42787, dropPct: 2.6 },
      { label: 'Leads', value: 1124, dropPct: 4.8 },
      { label: 'Sales', value: 54 },
    ],

    funnelStats: { conversionRate: '0.09', cpl: '$8.40', leadSaleRate: '4.8' },

    insights: [
      { type: 'success', icon: TrendingUp, title: 'Reels are your top driver', body: 'Reels generate 3.7× more reach than static image posts. Prioritise at least 3 Reels per week.', action: '→ Create more short-form video content' },
      { type: 'warning', icon: Clock, title: 'Post timing opportunity', body: 'Thursdays 7–9 PM show 38% higher engagement. Currently only 12% of posts go live in that window.', action: '→ Schedule more Thursday evening posts' },
      { type: 'info', icon: Users, title: 'Younger audience emerging', body: '18-24 age bracket grew by 22% this period. Tailor some content to this demographic to capitalize on growth.', action: '→ Experiment with trending audio & formats' },
      { type: 'tip', icon: Target, title: 'CTR below industry benchmark', body: 'Your 3.4% CTR trails the 5.2% category average. A/B test your CTA copy and button placement.', action: '→ Run a CTA copy test on top 3 posts' },
    ],

    formats: [
      { type: 'Reels', icon: Film, reach: '482.1k', trendPct: 14.2, barData: [40, 55, 48, 70, 65, 85, 100] },
      { type: 'Video', icon: Video, reach: '128.5k', trendPct: -2.4, barData: [80, 75, 70, 68, 72, 65, 60] },
      { type: 'Image', icon: ImageIcon, reach: '94.2k', trendPct: 8.9, barData: [50, 58, 62, 70, 74, 80, 88] },
      { type: 'Carousel', icon: Repeat2, reach: '215.0k', trendPct: 31.5, barData: [30, 42, 55, 68, 80, 92, 100] },
    ],

    posts: [
      { title: 'Why Every Business Needs AI-First Strategy', date: 'May 20', distribution: 'Organic', type: 'REEL', reach: 142502, engagement: '12.4k', saves: 842, shares: 1105, ctr: '3.4', watchTime: '14.2s' },
      { title: '10 Metrics That Actually Matter in 2026', date: 'May 18', distribution: 'Organic', type: 'IMAGE', reach: 88110, engagement: '4.1k', saves: 2301, shares: 456, ctr: '1.8', watchTime: null },
      { title: 'Step-by-Step Guide to Content Automation', date: 'May 15', distribution: 'Paid', type: 'CAROUSEL', reach: 212492, engagement: '18.2k', saves: 4591, shares: 921, ctr: '4.2', watchTime: null },
      { title: 'Behind the Scenes: Our AI Content Process', date: 'May 12', distribution: 'Organic', type: 'VIDEO', reach: 65401, engagement: '3.8k', saves: 512, shares: 88, ctr: '0.9', watchTime: '28.5s' },
      { title: 'Client Win: 10× ROI in 30 Days', date: 'May 10', distribution: 'Organic', type: 'IMAGE', reach: 55820, engagement: '6.2k', saves: 1890, shares: 344, ctr: '2.1', watchTime: null },
    ],

    postingFrequency: [
      { week: 'W1', count: 4 },
      { week: 'W2', count: 6 },
      { week: 'W3', count: 5 },
      { week: 'W4', count: 7 },
    ],

    bestTimes: [
      { slot: 'Thu 7–9PM', pct: 92 },
      { slot: 'Wed 12–2PM', pct: 78 },
      { slot: 'Fri 6–8PM', pct: 72 },
      { slot: 'Sat 10AM–12', pct: 65 },
      { slot: 'Tue 8–10PM', pct: 58 },
    ],

    ageGroups: [
      { age: '13-17', reach: 4, fans: 2 },
      { age: '18-24', reach: 22, fans: 18 },
      { age: '25-34', reach: 35, fans: 30 },
      { age: '35-44', reach: 22, fans: 25 },
      { age: '45-54', reach: 11, fans: 15 },
      { age: '55-64', reach: 4, fans: 7 },
      { age: '65+', reach: 2, fans: 3 },
    ],

    genderSplit: [
      { label: 'Women', value: 58, color: '#059669' },
      { label: 'Men', value: 42, color: '#6ee7b7' },
    ],

    topLocations: [
      { country: 'United States', pct: 42.8 },
      { country: 'United Kingdom', pct: 15.2 },
      { country: 'Germany', pct: 9.4 },
      { country: 'Australia', pct: 7.1 },
      { country: 'Canada', pct: 5.8 },
    ],

    devices: [
      { type: 'Mobile', pct: 82.4, icon: Smartphone },
      { type: 'Desktop', pct: 15.2, icon: Monitor },
      { type: 'Tablet', pct: 2.4, icon: Tablet },
    ],

    audienceGrowth: [80, 95, 88, 110, 125, 118, 140, 155, 148, 170, 185, 178, 200, 220],

    fanStats: { total: '24.8k', netNew: '842' },

    heatmap: [
      [1, 2, 3, 5, 4, 3],
      [2, 3, 4, 7, 6, 5],
      [1, 2, 5, 8, 7, 4],
      [2, 4, 6, 9, 8, 6],
      [3, 5, 7, 10, 9, 7],
      [4, 6, 8, 7, 6, 5],
      [3, 5, 6, 5, 4, 3],
    ],

    video: {
      stopRatio: 68.4,
      holdRate: 32.1,
      dropOff: 53,
      avgWatchTime: '0:24s',
      watchTimeDelta: -4,
      completionRate: 18.5,
      completionDelta: 2.1,
      replays: 1402,
      replaysDelta: 14,
      retentionCurve: [100, 90, 80, 72, 58, 48, 40, 34, 28, 24, 20, 17, 14, 12, 10, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1],
      prevRetentionCurve: [100, 88, 76, 65, 52, 42, 34, 28, 23, 19, 16, 13, 11, 9, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1],
      topCreatives: [
        { name: 'Why AI Changes Everything.mp4', uploaded: '4d ago', type: 'Reels', retention: 42.8, ctr: 3.12 },
        { name: 'Product Explainer_Final.mp4', uploaded: '1w ago', type: 'Video', retention: 38.2, ctr: 2.45 },
        { name: 'Testimonial_Hook_V3.mp4', uploaded: '2w ago', type: 'Reels', retention: 34.1, ctr: 1.98 },
      ],
    },
  };
}
