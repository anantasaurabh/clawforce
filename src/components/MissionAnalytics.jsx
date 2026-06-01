import React, { useState, useEffect, useCallback } from 'react';
import { Activity, BarChart3, Eye, Heart, Globe2, Zap, RefreshCw, Loader2, ExternalLink, TrendingUp, Clock, AlertCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useAuth } from '../contexts/AuthContext';
import { missionService, taskService } from '../services/firestore';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://dev-backend-clawforce.altovation.in';

// Platform colors and labels
const PLATFORM_CONFIG = {
  facebook: { label: 'Facebook', color: '#1877F2', bgClass: 'bg-blue-50', textClass: 'text-blue-700', borderClass: 'border-blue-200' },
  instagram: { label: 'Instagram', color: '#E4405F', bgClass: 'bg-pink-50', textClass: 'text-pink-700', borderClass: 'border-pink-200' },
  linkedin_social: { label: 'LinkedIn', color: '#0A66C2', bgClass: 'bg-sky-50', textClass: 'text-sky-700', borderClass: 'border-sky-200' },
  meta_ad_automation: { label: 'Meta Ads', color: '#0081FB', bgClass: 'bg-indigo-50', textClass: 'text-indigo-700', borderClass: 'border-indigo-200' },
};

function fmtNum(n) {
  if (n == null || isNaN(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

// Mini Sparkline SVG
function Sparkline({ data = [], color = '#059669', height = 32, width = 120 }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - ((v - min) / range) * (height - 4);
    return `${x},${y}`;
  });
  const fillPath = `M0,${height} L${pts.join(' L')} L${width},${height} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" width="100%" height={height} style={{ display: 'block' }}>
      <path d={fillPath} fill={color} fillOpacity="0.12" />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r="2.5" fill={color} />
    </svg>
  );
}

// Overview KPI Card
function KPICard({ label, value, icon: Icon, color = '#059669', sparkData }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-5 hover:border-emerald-100 hover:shadow-lg hover:shadow-emerald-50/80 transition-all duration-300 group relative overflow-hidden">
      <div className="absolute top-0 right-0 w-20 h-20 rounded-full opacity-0 group-hover:opacity-20 transition-opacity duration-500 -translate-y-6 translate-x-6" style={{ backgroundColor: color }} />
      <div className="flex items-start justify-between mb-2">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110" style={{ backgroundColor: `${color}15`, color }}>
          <Icon size={18} />
        </div>
      </div>
      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{label}</p>
      <p className="text-2xl font-black text-slate-900 leading-none">{value}</p>
      {sparkData && sparkData.length >= 2 && (
        <div className="mt-3">
          <Sparkline data={sparkData} color={color} />
        </div>
      )}
    </div>
  );
}

// Platform Breakdown Card
function PlatformCard({ provider, data }) {
  const config = PLATFORM_CONFIG[provider] || { label: provider, color: '#64748b', bgClass: 'bg-slate-50', textClass: 'text-slate-700', borderClass: 'border-slate-200' };
  const isLive = data.status === 'live';
  const isAuthRequired = data.status === 'auth_required';

  return (
    <div className={`rounded-2xl border p-5 transition-all duration-300 hover:shadow-md ${config.borderClass} bg-white`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${config.bgClass} ${config.textClass}`}>
            <Globe2 size={16} />
          </div>
          <div>
            <h4 className="text-sm font-black text-slate-900">{config.label}</h4>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{data.postCount} post{data.postCount !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${
          isLive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
          isAuthRequired ? 'bg-amber-50 text-amber-700 border-amber-200' :
          'bg-slate-50 text-slate-500 border-slate-200'
        }`}>
          {isLive ? 'Live' : isAuthRequired ? 'Auth Required' : data.status || 'Pending'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Reach</p>
          <p className="text-lg font-black text-slate-900">{fmtNum(data.reach)}</p>
        </div>
        <div>
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Engagement</p>
          <p className="text-lg font-black text-slate-900">{fmtNum(data.engagement)}</p>
        </div>
        <div>
          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Eng. Rate</p>
          <p className="text-lg font-black" style={{ color: config.color }}>{data.engagementRate}%</p>
        </div>
      </div>
    </div>
  );
}

// Post Performance Row
function PostRow({ post }) {
  const config = PLATFORM_CONFIG[post.platform] || { label: post.platform, bgClass: 'bg-slate-50', textClass: 'text-slate-700', borderClass: 'border-slate-200' };

  return (
    <tr className="group hover:bg-slate-50/80 transition-colors border-b border-slate-50 last:border-0">
      <td className="py-3 px-4">
        <div className="flex items-center gap-3">
          {post.thumbnail ? (
            <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0">
              <img src={post.thumbnail} alt="" className="w-full h-full object-cover" />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
              <Activity size={14} className="text-slate-400" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 leading-tight line-clamp-1">{post.title}</p>
            {post.publishedAt && (
              <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                {new Date(post.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
            )}
          </div>
        </div>
      </td>
      <td className="py-3 px-3">
        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${config.bgClass} ${config.textClass} ${config.borderClass}`}>
          {config.label}
        </span>
      </td>
      <td className="py-3 px-3 text-sm font-bold text-slate-700 tabular-nums">{fmtNum(post.reach)}</td>
      <td className="py-3 px-3 text-sm font-bold text-slate-700 tabular-nums">{fmtNum(post.engagement)}</td>
      <td className="py-3 px-3">
        <span className={`text-sm font-black ${parseFloat(post.ctr) > 2 ? 'text-emerald-600' : 'text-slate-500'}`}>
          {post.ctr}%
        </span>
      </td>
      <td className="py-3 px-3">
        {post.externalLink && (
          <a
            href={post.externalLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 uppercase tracking-widest transition-colors hover:underline flex items-center gap-1"
          >
            View <ExternalLink size={10} />
          </a>
        )}
      </td>
    </tr>
  );
}

export default function MissionAnalytics({ mission, tasks, posts: missionPosts }) {
  const { currentUser } = useAuth();
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [generating, setGenerating] = useState(false);

  const publishedPosts = missionPosts?.filter(p => p.status === 'completed') || [];
  const hasPublishedPosts = publishedPosts.length > 0;
  const allTasksComplete = tasks?.length > 0 && tasks.every(t => t.status === 'completed');

  // Fetch analytics from backend
  const fetchAnalytics = useCallback(async () => {
    if (!mission?.id || !currentUser?.uid) return;

    setLoading(true);
    setError(null);

    try {
      const encodedMissionId = encodeURIComponent(mission.id);
      const encodedUserId = encodeURIComponent(currentUser.uid);
      const url = `${BACKEND_URL}/api/missions/${encodedMissionId}/analytics?userId=${encodedUserId}`;
      const response = await fetch(url);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${response.status}`);
      }

      const data = await response.json();
      setAnalytics(data);
    } catch (err) {
      console.error('[MissionAnalytics] Fetch error:', err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [mission?.id, currentUser?.uid]);

  // Auto-fetch when published posts exist
  useEffect(() => {
    if (hasPublishedPosts) {
      fetchAnalytics();
    }
  }, [hasPublishedPosts, fetchAnalytics]);

  // Trigger the mission-analyzer agent
  const handleGenerateReport = async () => {
    if (!currentUser?.uid || !mission?.id) return;
    setGenerating(true);

    try {
      await taskService.createSilentOperation(
        currentUser.uid,
        'mission-analyzer',
        `Analyze Mission: ${mission.title}`,
        `Generate a comprehensive analytics report for mission ${mission.id}`,
        { parent_mission_id: mission.id }
      );
    } catch (err) {
      console.error('[MissionAnalytics] Failed to trigger analyzer:', err.message);
    } finally {
      setGenerating(false);
    }
  };

  // Format the lastAnalyzedAt timestamp
  const lastAnalyzed = mission.lastAnalyzedAt
    ? new Date(mission.lastAnalyzedAt.seconds ? mission.lastAnalyzedAt.seconds * 1000 : mission.lastAnalyzedAt).toLocaleString()
    : null;

  // --- EMPTY STATE: No published posts and tasks not all complete ---
  if (!hasPublishedPosts && !allTasksComplete && !mission.analytics_report) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4 p-8">
        <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shadow-sm">
          <Activity size={24} className="text-slate-300" />
        </div>
        <p className="text-sm font-medium">Analytics aggregation will appear here once posts are published.</p>
        <p className="text-xs text-slate-300">
          {tasks?.length > 0
            ? `${tasks.filter(t => t.status === 'completed').length}/${tasks.length} tasks completed`
            : 'Waiting for tasks to be created...'}
        </p>
      </div>
    );
  }

  // --- LOADING STATE ---
  if (loading && !analytics) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4 p-8">
        <Loader2 size={32} className="animate-spin text-brand-primary" />
        <p className="text-sm font-medium">Fetching analytics across platforms...</p>
      </div>
    );
  }

  // --- MAIN ANALYTICS VIEW ---
  return (
    <div className="max-w-5xl mx-auto w-full p-4 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">

      {/* Header Controls */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-black text-slate-900">Mission Analytics</h3>
          {lastAnalyzed && (
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1 mt-0.5">
              <Clock size={10} /> Last analyzed: {lastAnalyzed}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {hasPublishedPosts && (
            <button
              onClick={fetchAnalytics}
              disabled={loading}
              className="px-3 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition-colors disabled:opacity-50 flex items-center gap-1.5"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          )}
          <button
            onClick={handleGenerateReport}
            disabled={generating || !hasPublishedPosts}
            className="px-4 py-2 bg-brand-primary text-white rounded-xl text-xs font-bold hover:bg-brand-primary/90 transition-colors disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
            title={!hasPublishedPosts ? 'Publish posts first to generate a report' : ''}
          >
            {generating ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
            Generate AI Report
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle size={16} className="text-rose-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-rose-800">Failed to fetch analytics</p>
            <p className="text-xs text-rose-600 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* Overview KPI Cards */}
      {analytics?.overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KPICard
            label="Total Reach"
            value={fmtNum(analytics.overview.totalReach)}
            icon={Eye}
            color="#059669"
            sparkData={analytics.byPlatform?.facebook?.chartData?.map(d => d.reach)}
          />
          <KPICard
            label="Total Engagement"
            value={fmtNum(analytics.overview.totalEngagement)}
            icon={Heart}
            color="#059669"
            sparkData={analytics.byPlatform?.facebook?.chartData?.map(d => d.engagement)}
          />
          <KPICard
            label="Published Posts"
            value={analytics.overview.publishedPostCount}
            icon={BarChart3}
            color="#3b82f6"
          />
          <KPICard
            label="Platforms Active"
            value={analytics.overview.platformsActive?.length || 0}
            icon={Globe2}
            color="#7c3aed"
          />
        </div>
      )}

      {/* Engagement Rate Banner */}
      {analytics?.overview && analytics.overview.totalReach > 0 && (
        <div className="bg-gradient-to-r from-emerald-50 to-teal-50 rounded-2xl border border-emerald-100 p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700">
              <TrendingUp size={20} />
            </div>
            <div>
              <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Overall Engagement Rate</p>
              <p className="text-2xl font-black text-emerald-800">{analytics.overview.engagementRate}%</p>
            </div>
          </div>
          {analytics.overview.scheduledPostCount > 0 && (
            <div className="text-right">
              <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Still Scheduled</p>
              <p className="text-lg font-black text-emerald-800">{analytics.overview.scheduledPostCount} post{analytics.overview.scheduledPostCount !== 1 ? 's' : ''}</p>
            </div>
          )}
        </div>
      )}

      {/* Platform Breakdown */}
      {analytics?.byPlatform && Object.keys(analytics.byPlatform).length > 0 && (
        <div>
          <h4 className="text-sm font-black text-slate-900 uppercase tracking-wider mb-3">Platform Breakdown</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(analytics.byPlatform).map(([provider, data]) => (
              <PlatformCard key={provider} provider={provider} data={data} />
            ))}
          </div>
        </div>
      )}

      {/* Post Performance Table */}
      {analytics?.posts && analytics.posts.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-50 flex items-center justify-between">
            <div>
              <h4 className="font-black text-slate-900">Post Performance</h4>
              <p className="text-xs text-slate-400 font-medium mt-0.5">Individual post metrics from this mission</p>
            </div>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              {analytics.posts.length} post{analytics.posts.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50/60">
                  <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Post</th>
                  <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Platform</th>
                  <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Reach</th>
                  <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Engagement</th>
                  <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">CTR</th>
                  <th className="py-3 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {analytics.posts.map((p, i) => <PostRow key={p.id || i} post={p} />)}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AI-Generated Report */}
      {mission.analytics_report && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-violet-50 flex items-center justify-center text-violet-600">
                <Zap size={16} />
              </div>
              <div>
                <h4 className="font-black text-slate-900">AI Analytics Report</h4>
                <p className="text-xs text-slate-400 font-medium mt-0.5">
                  Generated by Mission Analyzer
                  {lastAnalyzed && ` · ${lastAnalyzed}`}
                </p>
              </div>
            </div>
          </div>
          <div className="p-6">
            <div className="text-slate-700">
              <ReactMarkdown
                components={{
                  h1: ({ node, ...props }) => <h1 className="text-2xl font-extrabold text-slate-900 mt-2 mb-6 pb-3 border-b border-slate-200/80" {...props} />,
                  h2: ({ node, ...props }) => <h2 className="text-lg font-bold text-slate-900 mt-8 mb-4" {...props} />,
                  h3: ({ node, ...props }) => <h3 className="text-base font-bold text-slate-800 mt-6 mb-3" {...props} />,
                  p: ({ node, ...props }) => <p className="text-slate-600 text-sm leading-relaxed mb-4" {...props} />,
                  ul: ({ node, ...props }) => <ul className="list-disc pl-5 space-y-2 mb-5 text-slate-600 text-sm" {...props} />,
                  ol: ({ node, ...props }) => <ol className="list-decimal pl-5 space-y-2 mb-5 text-slate-600 text-sm" {...props} />,
                  li: ({ node, ...props }) => <li className="leading-relaxed pl-1" {...props} />,
                  strong: ({ node, ...props }) => <strong className="font-bold text-slate-900" {...props} />,
                  hr: ({ node, ...props }) => <hr className="my-8 border-slate-200" {...props} />,
                  table: ({ node, ...props }) => <table className="w-full text-sm mb-6 border-collapse" {...props} />,
                  thead: ({ node, ...props }) => <thead className="bg-slate-50" {...props} />,
                  th: ({ node, ...props }) => <th className="text-left py-2 px-3 text-[10px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200" {...props} />,
                  td: ({ node, ...props }) => <td className="py-2 px-3 text-sm text-slate-700 border-b border-slate-100 font-medium" {...props} />,
                }}
              >
                {mission.analytics_report}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      )}

      {/* Empty state when tasks complete but no posts published yet */}
      {allTasksComplete && !hasPublishedPosts && !analytics && !mission.analytics_report && (
        <div className="bg-amber-50/50 border border-amber-100 rounded-2xl p-6 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div>
            <h4 className="text-sm font-black text-amber-900">All Tasks Completed</h4>
            <p className="text-xs text-amber-700/80 font-medium mt-1.5 leading-relaxed">
              All mission tasks have finished, but no posts have been published yet. Analytics will appear here once scheduled posts go live.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
