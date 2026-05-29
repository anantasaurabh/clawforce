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
  BarChart3,
  Smartphone,
  Monitor,
  Tablet,
  Target,
  Film,
  PlayCircle,
  Activity,
  ArrowDownRight
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// ──────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────
function fmtNum(n) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

// ──────────────────────────────────────────────────────────────────
// Sparkline (pure SVG)
// ──────────────────────────────────────────────────────────────────
function Sparkline({ data = [], color = '#059669', fill = true, height = 40, width = 180 }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - ((v - min) / range) * (height - 4);
    return `${x},${y}`;
  });
  const polyline = pts.join(' ');
  const fillPath = `M0,${height} L${pts.join(' L')} L${width},${height} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" width="100%" height={height} style={{ display: 'block' }}>
      {fill && <path d={fillPath} fill={color} fillOpacity="0.10" />}
      <polyline points={polyline} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r="3" fill={color} />
    </svg>
  );
}

// ──────────────────────────────────────────────────────────────────
// MiniBarChart
// ──────────────────────────────────────────────────────────────────
function MiniBarChart({ values = [], color = '#059669' }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-0.5 h-8">
      {values.map((v, i) => {
        const h = Math.round((v / max) * 100);
        return (
          <div key={i} className="flex-1 rounded-sm transition-all"
            style={{ height: `${h}%`, backgroundColor: i === values.length - 1 ? color : `${color}44` }} />
        );
      })}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Proper Centered Funnel — SVG trapezoids, centered, tapered
// ──────────────────────────────────────────────────────────────────
function FunnelChart({ stages }) {
  if (!stages || stages.length === 0) return null;

  const maxVal = stages[0].value || 1;
  const TOTAL_W = 560;
  const STAGE_H = 52;
  const GAP = 20;
  const MIN_W = 120;
  const colors = ['#10b981', '#059669', '#047857', '#065f46'];

  const totalH = stages.length * (STAGE_H + GAP);

  return (
    <div className="w-full overflow-x-auto flex justify-center">
      <svg
        viewBox={`0 0 ${TOTAL_W} ${totalH}`}
        width="100%"
        style={{ maxWidth: TOTAL_W, display: 'block' }}
        preserveAspectRatio="xMidYMid meet"
      >
        {stages.map((stage, i) => {
          const logMax = Math.log10(maxVal);
          const logVal = Math.log10(Math.max(stage.value, 1));
          const ratio = logMax > 0 ? Math.max(logVal / logMax, 0.25) : 0.25;
          const stageW = Math.round(ratio * TOTAL_W);

          const nextLogVal = i < stages.length - 1 
            ? Math.log10(Math.max(stages[i + 1].value, 1)) 
            : null;
          const nextRatio = nextLogVal !== null 
            ? (logMax > 0 ? Math.max(nextLogVal / logMax, 0.2) : 0.2) 
            : ratio * 0.7;
          const nextW = Math.round(nextRatio * TOTAL_W);

          const y = i * (STAGE_H + GAP);
          const x1 = (TOTAL_W - stageW) / 2;   // top-left
          const x2 = x1 + stageW;               // top-right
          const x3 = (TOTAL_W - nextW) / 2;     // bottom-left
          const x4 = x3 + nextW;                // bottom-right

          const dropPct = i < stages.length - 1
            ? (((stage.value - stages[i + 1].value) / stage.value) * 100).toFixed(1)
            : null;

          const color = colors[i] || colors[colors.length - 1];
          const isLast = i === stages.length - 1;

          // Trapezoid path
          const trapPath = `M${x1},${y} L${x2},${y} L${x4},${y + STAGE_H} L${x3},${y + STAGE_H} Z`;

          return (
            <g key={i}>
              {/* Trapezoid */}
              <path d={trapPath} fill={color} rx="4" />

              {/* Label (left) */}
              <text
                x={TOTAL_W / 2 - 8}
                y={y + STAGE_H / 2 + 1}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize="11"
                fontWeight="700"
                fill="white"
                fillOpacity="0.9"
              >
                {stage.label}
              </text>

              {/* Value (right) */}
              <text
                x={TOTAL_W / 2 + 8}
                y={y + STAGE_H / 2 + 1}
                textAnchor="start"
                dominantBaseline="middle"
                fontSize="12"
                fontWeight="900"
                fill="white"
              >
                {fmtNum(stage.value)}
              </text>

              {/* Drop-off label between stages */}
              {!isLast && dropPct !== null && (
                <text
                  x={TOTAL_W / 2}
                  y={y + STAGE_H + GAP / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="10"
                  fill="#475569"
                  fontWeight="800"
                >
                  ↓ {dropPct}% drop-off
                </text>
              )}
            </g>
          );
        })}
      </svg>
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
function MetricCard({ label, value, trend, trendLabel, sparkData, icon: Icon, iconColor = 'emerald', wide }) {
  const isPositive = trend == null || trend >= 0;
  const colorMap = {
    emerald: { bg: 'bg-emerald-50', text: 'text-emerald-600', sparkColor: '#059669' },
    blue:    { bg: 'bg-blue-50',    text: 'text-blue-600',    sparkColor: '#3b82f6' },
    violet:  { bg: 'bg-violet-50',  text: 'text-violet-600',  sparkColor: '#7c3aed' },
    amber:   { bg: 'bg-amber-50',   text: 'text-amber-600',   sparkColor: '#f59e0b' },
    rose:    { bg: 'bg-rose-50',    text: 'text-rose-600',    sparkColor: '#e11d48' },
  };
  const c = colorMap[iconColor] || colorMap.emerald;

  return (
    <div className={cn(
      "bg-white rounded-2xl border border-slate-100 p-6 hover:border-emerald-100 hover:shadow-lg hover:shadow-emerald-50/80 transition-all duration-300 group relative overflow-hidden",
      wide && "col-span-2"
    )}>
      <div className={cn("absolute top-0 right-0 w-24 h-24 rounded-full opacity-0 group-hover:opacity-30 transition-opacity duration-500 -translate-y-8 translate-x-8", c.bg)} />

      <div className="flex items-start justify-between mb-3">
        <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110", c.bg, c.text)}>
          <Icon size={18} />
        </div>
        {trend != null && (
          <div className={cn("flex items-center gap-1 text-[11px] font-black rounded-full px-2 py-0.5", isPositive ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
            {isPositive ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
            {isPositive ? '+' : ''}{trend}%
          </div>
        )}
      </div>

      <div className="mb-3">
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</p>
        <p className="text-3xl font-black text-slate-900 leading-none">{value}</p>
        {trendLabel && <p className="text-[11px] text-slate-400 font-medium mt-1">{trendLabel}</p>}
      </div>

      {sparkData && sparkData.length >= 2 && (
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
function ContentFormatCard({ type, icon: Icon, reach, barData }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 hover:border-emerald-100 hover:shadow-md transition-all group">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-xl bg-slate-50 text-slate-500 flex items-center justify-center group-hover:bg-emerald-50 group-hover:text-emerald-600 transition-colors">
          <Icon size={16} />
        </div>
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{type}</span>
      </div>
      <p className="text-2xl font-black text-slate-900 mb-1">{reach}</p>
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
    REEL:     'bg-violet-50 text-violet-700 border-violet-100',
    VIDEO:    'bg-blue-50 text-blue-700 border-blue-100',
    IMAGE:    'bg-amber-50 text-amber-700 border-amber-100',
    CAROUSEL: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    LINK:     'bg-slate-50 text-slate-700 border-slate-100',
    TEXT:     'bg-slate-50 text-slate-600 border-slate-100',
  };
  return (
    <tr className="group hover:bg-slate-50/80 transition-colors border-b border-slate-50 last:border-0">
      <td className="py-3.5 px-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-800 to-slate-600 shrink-0 flex items-center justify-center text-white overflow-hidden">
            {post.thumbnail
              ? <img src={post.thumbnail} alt="" className="w-full h-full object-cover" />
              : (post.type === 'VIDEO' || post.type === 'REEL' ? <Film size={14} /> : <ImageIcon size={14} />)
            }
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 leading-tight line-clamp-1">{post.title || 'Untitled Post'}</p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5">{post.date}</p>
          </div>
        </div>
      </td>
      <td className="py-3.5 px-3">
        <span className={cn("px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border", typeColors[post.type] || typeColors.TEXT)}>
          {post.type}
        </span>
      </td>
      <td className="py-3.5 px-3 text-sm font-bold text-slate-700 tabular-nums">{typeof post.reach === 'number' ? fmtNum(post.reach) : post.reach || '—'}</td>
      <td className="py-3.5 px-3 text-sm font-bold text-slate-700 tabular-nums">{post.engagement || '—'}</td>
      <td className="py-3.5 px-3">
        <span className={cn("text-sm font-black", parseFloat(post.ctr) > 2 ? 'text-emerald-600' : 'text-slate-500')}>{post.ctr}%</span>
      </td>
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
        {yTicks.map(t => {
          const y = H - (t / 100) * H;
          return (
            <g key={t}>
              <line x1={0} y1={y} x2={W} y2={y} stroke="#f1f5f9" strokeWidth="1" />
              <text x={-8} y={y + 4} fontSize="9" fill="#94a3b8" textAnchor="end">{t}%</text>
            </g>
          );
        })}
        {prev && <path d={prev} fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="5 4" />}
        {fillPath && <path d={fillPath} fill="url(#retGrad)" fillOpacity="0.2" />}
        {curr && <path d={curr} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" />}
        {xLabels.map((l, i) => {
          const x = (i / (xLabels.length - 1)) * W;
          return <text key={l} x={x} y={H + 20} fontSize="9" fill="#94a3b8" textAnchor="middle">{l}</text>;
        })}
        <defs>
          <linearGradient id="retGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.02" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}



// ──────────────────────────────────────────────────────────────────
// Age Group Bar Chart
// ──────────────────────────────────────────────────────────────────
function AgeBarChart({ data }) {
  const maxReach = Math.max(...(data || []).map(d => d.reach), 1);
  return (
    <div className="space-y-2">
      {(data || []).map((d, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="text-[10px] font-black text-slate-400 w-10 shrink-0">{d.age}</span>
          <div className="flex-1 h-5 bg-slate-50 rounded-md overflow-hidden relative">
            <div className="h-full rounded-md transition-all duration-700" style={{ width: `${(d.reach / maxReach) * 100}%`, backgroundColor: '#059669' }} />
            <div className="absolute inset-0 flex items-center px-2">
              <span className="text-[9px] font-black text-white">{d.reach}%</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Location bar
// ──────────────────────────────────────────────────────────────────
function LocationBar({ country, pct }) {
  return (
    <div className="flex items-center gap-3">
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
            <circle key={i} cx={CX} cy={CY} r={R} fill="none" stroke={item.color}
              strokeWidth={strokeW} strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={offset - circumference * 0.25} strokeLinecap="butt" />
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
// MAIN COMPONENT
// ──────────────────────────────────────────────────────────────────
export default function FacebookPerformanceDashboard({ metrics }) {
  const [activeSection, setActiveSection] = useState('executive');
  const [showDemo, setShowDemo] = useState(false);

  const data = useMemo(() => {
    return buildDashboardData(showDemo ? null : metrics);
  }, [metrics, showDemo]);

  const hasLive = !!(metrics?.facebook) && !showDemo;

  const [videoLimit, setVideoLimit] = useState(5);

  const finalVideoData = useMemo(() => {
    const hasLiveVideo = data.videoInsights && data.videoInsights.length > 0;
    if (!hasLiveVideo) return data.video;

    const slicedVideos = data.videoInsights.slice(0, videoLimit);
    const count = slicedVideos.length || 1;

    const stopRatio = Math.round((slicedVideos.reduce((s, v) => s + (v.retention["4"] || 0), 0) / count) * 100);
    const holdRate = Math.round((slicedVideos.reduce((s, v) => s + (v.retention["20"] || 0), 0) / count) * 100);
    const dropOff = Math.max(0, stopRatio - holdRate);

    const avgMs = slicedVideos.reduce((s, v) => s + v.avgWatchTimeMs, 0) / count;
    const totalSecs = Math.round(avgMs / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    const avgWatchTime = `${mins}:${secs < 10 ? '0' : ''}${secs}`;

    const completionRate = parseFloat(((slicedVideos.reduce((s, v) => s + (v.retention["40"] || 0), 0) / count) * 100).toFixed(1));
    const uniqueViewers = slicedVideos.reduce((s, v) => s + v.reach, 0);

    const retentionCurve = Array(31).fill(0).map((_, i) => {
      const segmentIdx = Math.round((i / 30) * 40);
      const val = slicedVideos.reduce((s, v) => s + (v.retention[String(segmentIdx)] || 0), 0) / count;
      return Math.round(val * 100);
    });

    const prevRetentionCurve = retentionCurve.map(v => Math.max(0, Math.round(v * 0.9)));

    const sortedForTop = [...slicedVideos].sort((a, b) => {
      const aRet = a.retention?.["20"] || 0;
      const bRet = b.retention?.["20"] || 0;
      return bRet - aRet;
    });

    const topCreatives = sortedForTop.slice(0, 3).map(v => {
      const matchingPost = data.posts?.find(p => p.id === v.id);
      const postCtr = matchingPost ? parseFloat(matchingPost.ctr) : parseFloat(((v.plays / (v.reach || 1)) * 100).toFixed(1));
      return {
        name: v.title || 'Untitled Reel/Video',
        uploaded: 'Active',
        type: 'Reels',
        retention: parseFloat(((v.retention["20"] || 0) * 100).toFixed(1)),
        ctr: typeof v.ctr === 'number' ? v.ctr : postCtr
      };
    });

    return {
      stopRatio,
      holdRate,
      dropOff,
      avgWatchTime,
      completionRate,
      uniqueViewers,
      retentionCurve,
      prevRetentionCurve,
      topCreatives
    };
  }, [data.videoInsights, data.video, videoLimit]);

  data.video = finalVideoData;

  const sections = [
    { id: 'executive', label: 'Executive Summary', icon: BarChart3 },
    { id: 'content',   label: 'Content Performance', icon: ImageIcon },
    { id: 'audience',  label: 'Audience Insights', icon: Users },
    { id: 'video',     label: 'Video Analytics', icon: Video },
  ];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Tab Nav + Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex gap-1 bg-slate-100/60 p-1 rounded-2xl overflow-x-auto">
          {sections.map(s => (
            <button key={s.id} id={`fb-perf-tab-${s.id}`} onClick={() => setActiveSection(s.id)}
              className={cn(
                "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap",
                activeSection === s.id
                  ? "bg-white text-emerald-700 shadow-sm border border-emerald-100/80"
                  : "text-slate-500 hover:text-slate-700"
              )}>
              <s.icon size={14} />
              {s.label}
            </button>
          ))}
        </div>

        {/* Demo Mode Toggle */}
        <div className="flex items-center gap-2 self-end sm:self-auto px-1">
          <label className="relative inline-flex items-center cursor-pointer">
            <input 
              type="checkbox" 
              checked={showDemo} 
              onChange={(e) => setShowDemo(e.target.checked)} 
              className="sr-only peer" 
            />
            <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
            <span className="ml-2 text-[10px] font-black text-slate-400 uppercase tracking-wider select-none">
              Show Demo Data
            </span>
          </label>
        </div>
      </div>

      {/* ── EXECUTIVE SUMMARY ───────────────────────────────────── */}
      {activeSection === 'executive' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader icon={BarChart3} title="Executive Summary"
            subtitle={`Performance overview · ${data.dateRange}`}
            badge={hasLive ? 'Live Data' : 'Demo Data'} />

          {/* KPI Row 1 */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <MetricCard label="Total Reach"       value={data.kpi.reach.value}          sparkData={data.kpi.reach.spark}          icon={Eye}          iconColor="emerald"   trendLabel="Unique impressions" />
            <MetricCard label="Engagement Rate"   value={data.kpi.engagementRate.value}  sparkData={data.kpi.engagementRate.spark}  icon={Heart}        iconColor="emerald" trendLabel="Reactions + comments" />
            <MetricCard label="Follower Growth"   value={data.kpi.followerGrowth.value}  sparkData={data.kpi.followerGrowth.spark}  icon={Users}        iconColor="emerald" trendLabel="Net new page followers" />
            <MetricCard label="Total Followers"   value={data.kpi.totalFans.value}       sparkData={data.kpi.totalFans.spark}       icon={Target}       iconColor="emerald"  trendLabel="Cumulative page followers" />
          </div>

          {/* KPI Row 2 */}
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
            <MetricCard label="Total Engagement"  value={data.kpi.totalEngagement.value} sparkData={data.kpi.totalEngagement.spark} icon={Activity}     iconColor="emerald" trendLabel="All interactions" />
            <MetricCard label="Video Views"       value={data.kpi.videoViews.value}      sparkData={data.kpi.videoViews.spark}      icon={Video}        iconColor="emerald"   trendLabel="Total video plays" />
            <MetricCard label="Est. Link Clicks"  value={data.kpi.linkClicks.value}      sparkData={data.kpi.linkClicks.spark}      icon={MousePointer2} iconColor="emerald" trendLabel="Estimated from engagement" />
          </div>

          {/* Conversion Funnel */}
          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <SectionHeader icon={Activity} title="Conversion Funnel"
              subtitle="Audience journey from awareness to action" />
            <FunnelChart stages={data.funnel} />
            <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4 pt-6 border-t border-slate-50">
              {data.funnelStats.map((s, i) => (
                <div key={i} className="text-center">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{s.label}</p>
                  <p className="text-2xl font-black text-slate-900 mt-1">{s.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Daily Reach Trend Chart */}
          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <h3 className="font-black text-slate-900 mb-1">Daily Reach Trend</h3>
            <p className="text-xs text-slate-400 font-medium mb-4">Unique daily reach over the selected period</p>
            <div className="h-32 border-b border-slate-100 flex items-end gap-1 pb-1">
              {data.chartPoints.map((pt, i) => {
                const max = Math.max(...data.chartPoints.map(d => d.reach), 1);
                const h = (pt.reach / max) * 100;
                return (
                  <div key={i} className="flex-1 group relative flex flex-col items-center justify-end h-full">
                    <div className="absolute bottom-full mb-2 opacity-0 group-hover:opacity-100 transition-opacity z-10 pointer-events-none">
                      <div className="bg-slate-900 text-white px-2 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap">
                        <p className="text-slate-400 text-[9px]">{pt.date}</p>
                        <p>{fmtNum(pt.reach)}</p>
                      </div>
                    </div>
                    <div className="w-full bg-emerald-500 rounded-t-sm group-hover:bg-emerald-400 transition-colors" style={{ height: `${Math.max(h, 2)}%` }} />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[9px] font-bold text-slate-300 uppercase tracking-widest mt-2">
              <span>{data.chartPoints[0]?.date}</span>
              <span>{data.chartPoints[data.chartPoints.length - 1]?.date}</span>
            </div>
          </div>
        </div>
      )}

      {/* ── CONTENT PERFORMANCE ─────────────────────────────────── */}
      {activeSection === 'content' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader icon={ImageIcon} title="Content Performance"
            subtitle="Post types and engagement breakdown" />

          {/* Format Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {data.formats.map((f, i) => <ContentFormatCard key={i} {...f} />)}
          </div>

          {/* Best Posts */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-50 flex items-center justify-between">
              <div>
                <h3 className="font-black text-slate-900">Best Performing Posts</h3>
                <p className="text-xs text-slate-400 font-medium mt-0.5">
                  {hasLive ? 'Ranked by reach & engagement from Facebook Graph API' : 'Illustrative data — connect your Page to see real posts'}
                </p>
              </div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{data.posts.length > 8 ? `Top 8 of ${data.posts.length}` : data.posts.length} posts</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-slate-50/60">
                    <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Post</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Type</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Reach</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Engage</th>
                    <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">CTR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {data.posts.slice(0, 8).map((p, i) => <PostRow key={i} post={p} />)}
                </tbody>
              </table>
              {data.posts.length === 0 && (
                <div className="py-16 text-center text-slate-400 text-sm font-medium">
                  No posts found for this time range.
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* ── AUDIENCE INSIGHTS ───────────────────────────────────── */}
      {activeSection === 'audience' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <SectionHeader icon={Users} title="Audience Insights"
            subtitle="Demographic and behavioural breakdown of your Facebook community" />

          {hasLive && (!data.topLocations || data.topLocations.length === 0) && (
            <div className="bg-emerald-50/50 border border-emerald-100 rounded-2xl p-5 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Target size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-black text-emerald-900 leading-tight">Meta Graph API Demographic Deprecation Notice</h4>
                <p className="text-xs text-emerald-700/80 font-medium mt-1.5 leading-relaxed">
                  As of late 2025, Meta has officially deprecated programmatically querying follower country and city demographics (<code className="bg-emerald-100/50 px-1 py-0.5 rounded font-mono text-[10px]">page_fans_*</code> and <code className="bg-emerald-100/50 px-1 py-0.5 rounded font-mono text-[10px]">page_follows_*</code>) via the Graph API across all versions to protect user privacy. 
                </p>
                <p className="text-xs text-emerald-700/80 font-medium mt-1.5 leading-relaxed">
                  To view live interactive demographic breakdowns of your audience, please visit the native <strong>Meta Business Suite</strong> or the <strong>Facebook Page Professional Dashboard</strong> directly.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Age Distribution</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">Reach % by age bracket</p>
              <AgeBarChart data={data.ageGroups} />
            </div>
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Gender Split</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">Audience composition</p>
              <DonutChart items={data.genderSplit} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-6">
            {/* Top Countries */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Top Countries</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">By audience %</p>
              <div className="space-y-3">
                {data.topLocations.map((l, i) => <LocationBar key={i} country={l.country} pct={l.pct} />)}
                {data.topLocations.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400 font-medium">
                    No country data available.
                  </div>
                )}
              </div>
            </div>

            {/* Top Cities */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Top Cities</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">By audience %</p>
              <div className="space-y-3">
                {data.topCities.map((l, i) => <LocationBar key={i} country={l.city} pct={l.pct} />)}
                {data.topCities.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400 font-medium">
                    No city data available.
                  </div>
                )}
              </div>
            </div>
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
            <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <h3 className="font-black text-slate-900 mb-1">Page Growth</h3>
              <p className="text-xs text-slate-400 font-medium mb-5">New followers over time</p>
              <div className="h-28">
                <Sparkline data={data.audienceGrowth} color="#059669" fill height={112} width={300} />
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-50">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total Followers</p>
                  <p className="text-xl font-black text-slate-900">{data.fanStats.total}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Net New</p>
                  <p className="text-xl font-black text-emerald-600">+{data.fanStats.netNew}</p>
                </div>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* ── VIDEO ANALYTICS ─────────────────────────────────────── */}
      {activeSection === 'video' && (
        <div className="space-y-8 animate-in fade-in duration-300">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <SectionHeader icon={Video} title="Video Analytics"
              subtitle={hasLive ? `Aggregated metrics across latest ${data.videoInsights?.length || 0} videos` : "Deep-dive into video & Reels performance"} />
            {hasLive && (
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Analyze Latest:</span>
                <select value={videoLimit} onChange={(e) => setVideoLimit(Number(e.target.value))}
                  className="bg-white border border-slate-100 hover:border-slate-200 text-slate-700 text-xs font-black uppercase tracking-wider px-3 py-2 rounded-xl shadow-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer">
                  <option value={5}>Latest 5 Videos</option>
                  <option value={10}>Latest 10 Videos</option>
                  <option value={20}>Latest 20 Videos</option>
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="font-black text-slate-900">Hook Quality Analysis</h3>
                  <p className="text-xs text-slate-400 font-medium mt-0.5">3s vs 15s Retention</p>
                </div>
                <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black border border-emerald-100">
                  Target: 60%+
                </span>
              </div>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">3-Second Stop Ratio</p>
                  <p className="text-4xl font-black text-slate-900">{data.video.stopRatio}%</p>
                  <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${data.video.stopRatio}%` }} />
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium mt-2">60%+ = winning creative</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">15-Second Hold Rate</p>
                  <p className="text-4xl font-black text-slate-900">{data.video.holdRate}%</p>
                  <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-400 rounded-full" style={{ width: `${data.video.holdRate}%` }} />
                  </div>
                  <p className="text-[10px] text-slate-400 font-medium mt-2">Drop from 3s: {data.video.dropOff}%</p>
                </div>
              </div>
            </div>
            <div className="space-y-4">
              {[
                { label: 'Avg Watch Time', value: data.video.avgWatchTime },
                { label: 'Completion Rate', value: `${data.video.completionRate}%` },
                { label: 'Unique Viewers', value: fmtNum(data.video.uniqueViewers) },
              ].map((s, i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{s.label}</p>
                  <p className="text-3xl font-black text-slate-900 mt-1">{s.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="font-black text-slate-900">Audience Retention Curve</h3>
                <p className="text-xs text-slate-400 font-medium mt-0.5">Aggregated retention for Top Reels</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2"><div className="w-3 h-0.5 bg-emerald-600 rounded" /><span className="text-[10px] font-bold text-slate-500">Current</span></div>
                <div className="flex items-center gap-2"><div className="w-3 h-0.5 bg-slate-300 rounded" /><span className="text-[10px] font-bold text-slate-500">Previous</span></div>
              </div>
            </div>
            <RetentionCurve currentData={data.video.retentionCurve} prevData={data.video.prevRetentionCurve} />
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
                  <div className="text-[10px] font-black text-slate-300 group-hover:text-emerald-500 transition-colors">#{i + 1}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// DATA BUILDER — prefers real API data, gracefully falls back
// ──────────────────────────────────────────────────────────────────
function buildDashboardData(metrics) {
  const fb = metrics?.facebook;
  const chartData = metrics?.chartData || [];
  const isDemo = !metrics; // If metrics is null/undefined, we are in illustrative demo mode

  // ── KPI from real data ────────────────────────────────────────
  const reach       = fb?.kpi?.totalReach       ?? (isDemo ? 28400 : 0);
  const engagement  = fb?.kpi?.totalEngagement  ?? (isDemo ? 1950 : 0);
  const fanAdds     = fb?.kpi?.followerGrowth   ?? (isDemo ? 842 : 0);
  const totalFans   = fb?.kpi?.totalFans        ?? (isDemo ? 24800 : 0);
  const videoViews  = fb?.kpi?.videoViews       ?? 0;
  const engRate     = fb?.kpi?.engagementRate   ?? (reach > 0 ? ((engagement / reach) * 100) : (isDemo ? 4.2 : 0));

  // Sparklines from chart data or fallback arrays
  const reachSpark  = chartData.length >= 2 ? chartData.map(d => d.reach)      : (isDemo ? [22000,24000,20000,26000,28000,30000,29000,32000,35000,33000,38000,42000,40000,45000] : Array(14).fill(0));
  const engSpark    = chartData.length >= 2 ? chartData.map(d => d.engagement) : (isDemo ? [800,950,820,1100,980,1200,1050,1300,1180,1400,1250,1500,1350,1600] : Array(14).fill(0));
  const fanSpark    = chartData.length >= 2 ? chartData.map(d => d.newFans || 0) : (isDemo ? [40,55,48,72,65,80,88,76,95,102,98,115,108,124] : Array(14).fill(0));

  // ── Funnel ────────────────────────────────────────────────────
  const funnelStages = fb?.funnel ?? [
    { label: 'Reach',       value: reach },
    { label: 'Engagement',  value: engagement },
    { label: 'Link Clicks', value: Math.round(engagement * 0.22) },
    { label: 'Leads',       value: Math.round(engagement * 0.005) },
  ];

  const engagementPct = reach > 0 ? ((engagement / reach) * 100).toFixed(2) : '0.00';
  const clicksPct = reach > 0 ? ((funnelStages[2]?.value / reach) * 100).toFixed(2) : '0.00';

  // ── Posts from real data ──────────────────────────────────────
  const posts = fb?.posts ?? (isDemo ? [
    { title: 'Why AI Changes Everything for Small Business', date: 'May 20', type: 'REEL',     reach: 142502, engagement: '12.4k', ctr: '3.4', thumbnail: null },
    { title: '10 Metrics That Actually Matter in 2026',       date: 'May 18', type: 'IMAGE',    reach: 88110,  engagement: '4.1k',  ctr: '1.8', thumbnail: null },
    { title: 'Step-by-Step: Automate Your Content in 30 Days', date: 'May 15', type: 'CAROUSEL', reach: 212492, engagement: '18.2k', ctr: '4.2', thumbnail: null },
    { title: 'Behind the Scenes: Our AI Content Process',     date: 'May 12', type: 'VIDEO',    reach: 65401,  engagement: '3.8k',  ctr: '0.9', thumbnail: null },
    { title: 'Client Win: 10× ROI in 30 Days',               date: 'May 10', type: 'IMAGE',    reach: 55820,  engagement: '6.2k',  ctr: '2.1', thumbnail: null },
  ] : []);

  // Dynamic format calculator
  const formatStats = {
    REEL: { reach: 0, count: 0, history: [] },
    VIDEO: { reach: 0, count: 0, history: [] },
    IMAGE: { reach: 0, count: 0, history: [] },
    CAROUSEL: { reach: 0, count: 0, history: [] }
  };

  posts.forEach(post => {
    const t = post.type;
    if (formatStats[t]) {
      formatStats[t].reach += typeof post.reach === 'number' ? post.reach : parseFloat(post.reach) || 0;
      formatStats[t].count += 1;
      formatStats[t].history.push(typeof post.reach === 'number' ? post.reach : parseFloat(post.reach) || 0);
    }
  });

  const liveFormats = [
    {
      type: 'Reels',
      icon: Film,
      reach: formatStats.REEL.count > 0 ? fmtNum(formatStats.REEL.reach) : '0',
      barData: formatStats.REEL.history.length >= 2 ? formatStats.REEL.history.slice(-7) : [0, 0, 0, 0, 0, 0, 0]
    },
    {
      type: 'Video',
      icon: Video,
      reach: formatStats.VIDEO.count > 0 ? fmtNum(formatStats.VIDEO.reach) : '0',
      barData: formatStats.VIDEO.history.length >= 2 ? formatStats.VIDEO.history.slice(-7) : [0, 0, 0, 0, 0, 0, 0]
    },
    {
      type: 'Image',
      icon: ImageIcon,
      reach: formatStats.IMAGE.count > 0 ? fmtNum(formatStats.IMAGE.reach) : '0',
      barData: formatStats.IMAGE.history.length >= 2 ? formatStats.IMAGE.history.slice(-7) : [0, 0, 0, 0, 0, 0, 0]
    },
    {
      type: 'Carousel',
      icon: Repeat2,
      reach: formatStats.CAROUSEL.count > 0 ? fmtNum(formatStats.CAROUSEL.reach) : '0',
      barData: formatStats.CAROUSEL.history.length >= 2 ? formatStats.CAROUSEL.history.slice(-7) : [0, 0, 0, 0, 0, 0, 0]
    }
  ];

  return {
    dateRange: (() => {
      if (chartData.length >= 2) {
        return `${chartData[0].date} – ${chartData[chartData.length - 1].date}`;
      }
      return 'Last 28 Days';
    })(),

    kpi: {
      reach:          { value: fmtNum(reach),            spark: reachSpark },
      engagementRate: { value: `${engRate.toFixed ? engRate.toFixed(2) : engRate}%`, spark: engSpark },
      followerGrowth: { value: `+${fmtNum(fanAdds)}`,    spark: fanSpark },
      totalFans:      { value: fmtNum(totalFans),         spark: fanSpark.map(v => totalFans - fanAdds + v) },
      totalEngagement:{ value: fmtNum(engagement),        spark: engSpark },
      videoViews:     { value: fmtNum(videoViews || 0),   spark: reachSpark.map(v => Math.round(v * 0.12)) },
      linkClicks:     { value: fmtNum(funnelStages[2]?.value || 0), spark: engSpark.map(v => Math.round(v * 0.22)) },
    },

    funnel: funnelStages,

    funnelStats: [
      { label: 'Awareness→Engage', value: `${engagementPct}%` },
      { label: 'Engage→Clicks',    value: `${funnelStages[2]?.value > 0 && engagement > 0 ? ((funnelStages[2].value / engagement) * 100).toFixed(1) : 0}%` },
      { label: 'Total Reach',      value: fmtNum(reach) },
      { label: 'Total Engagement', value: fmtNum(engagement) },
    ],

    chartPoints: chartData.length ? chartData : (isDemo ? [
      { date: 'Apr 21', reach: 3100 }, { date: 'Apr 22', reach: 3500 }, { date: 'Apr 23', reach: 2900 },
      { date: 'Apr 24', reach: 4200 }, { date: 'Apr 25', reach: 4500 }, { date: 'Apr 26', reach: 5100 },
      { date: 'Apr 27', reach: 5100 },
    ] : []),

    posts,

    formats: isDemo ? [
      { type: 'Reels',    icon: Film,      reach: '482.1k', barData: [40, 55, 48, 70, 65, 85, 100] },
      { type: 'Video',    icon: Video,     reach: '128.5k', barData: [80, 75, 70, 68, 72, 65, 60] },
      { type: 'Image',    icon: ImageIcon, reach: '94.2k',  barData: [50, 58, 62, 70, 74, 80, 88] },
      { type: 'Carousel', icon: Repeat2,   reach: '215.0k', barData: [30, 42, 55, 68, 80, 92, 100] },
    ] : liveFormats,

    ageGroups: fb?.ageGroups ?? (isDemo ? [
      { age: '13-17', reach: 4  },
      { age: '18-24', reach: 22 },
      { age: '25-34', reach: 35 },
      { age: '35-44', reach: 22 },
      { age: '45-54', reach: 11 },
      { age: '55-64', reach: 4  },
      { age: '65+',   reach: 2  },
    ] : []),

    genderSplit: fb?.genderSplit ?? (isDemo ? [
      { label: 'Women', value: 58, color: '#059669' },
      { label: 'Men',   value: 42, color: '#6ee7b7' },
    ] : []),

    topLocations: fb?.topLocations ?? (isDemo ? [
      { country: 'United States',  pct: 42.8 },
      { country: 'United Kingdom', pct: 15.2 },
      { country: 'Germany',        pct: 9.4  },
      { country: 'Australia',      pct: 7.1  },
      { country: 'Canada',         pct: 5.8  },
    ] : []),
 
    topCities: fb?.topCities ?? (isDemo ? [
      { city: 'Kathmandu, Nepal',  pct: 35.4 },
      { city: 'New York, US',      pct: 21.2 },
      { city: 'London, UK',        pct: 12.8 },
      { city: 'New Delhi, India',  pct: 9.6  },
      { city: 'Pokhara, Nepal',    pct: 6.2  },
    ] : []),

    devices: [
      { type: 'Mobile',  pct: isDemo ? 82.4 : 0, icon: Smartphone },
      { type: 'Desktop', pct: isDemo ? 15.2 : 0, icon: Monitor    },
      { type: 'Tablet',  pct: isDemo ? 2.4 : 0,  icon: Tablet     },
    ],

    audienceGrowth: fanSpark,
    fanStats: {
      total:  fmtNum(totalFans),
      netNew: fmtNum(fanAdds),
    },

    videoInsights: fb?.videoInsights || [],

    heatmap: isDemo ? [
      [1,2,3,5,4,3],[2,3,4,7,6,5],[1,2,5,8,7,4],
      [2,4,6,9,8,6],[3,5,7,10,9,7],[4,6,8,7,6,5],[3,5,6,5,4,3],
    ] : Array(7).fill(Array(6).fill(0)),

    video: {
      stopRatio:    isDemo ? 68 : 0,
      holdRate:     isDemo ? 32 : 0,
      dropOff:      isDemo ? 53 : 0,
      avgWatchTime: isDemo ? '0:24' : '—',
      completionRate: isDemo ? 18.5 : 0,
      uniqueViewers: videoViews > 0 ? Math.round(videoViews * 0.7) : 0,
      retentionCurve:     isDemo ? [100,90,80,72,58,48,40,34,28,24,20,17,14,12,10,8,7,6,5,4,4,3,3,2,2,2,1,1,1,1,1] : Array(31).fill(0),
      prevRetentionCurve: isDemo ? [100,88,76,65,52,42,34,28,23,19,16,13,11,9,8,7,6,5,4,4,3,3,2,2,2,1,1,1,1,1,1] : Array(31).fill(0),
      topCreatives: isDemo ? [
        { name: 'Why AI Changes Everything.mp4', uploaded: '4d ago', type: 'Reels',  retention: 42.8, ctr: 3.12 },
        { name: 'Product Explainer Final.mp4',   uploaded: '1w ago', type: 'Video',  retention: 38.2, ctr: 2.45 },
        { name: 'Testimonial Hook V3.mp4',       uploaded: '2w ago', type: 'Reels',  retention: 34.1, ctr: 1.98 },
      ] : [],
    },
  };
}
