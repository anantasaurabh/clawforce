import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Globe,
  Users,
  Camera,
  Mail,
  Loader2,
  AlertCircle,
  Plus,
  Trash2,
  LayoutGrid,
  CheckCircle2,
  ChevronDown,
  Bot
} from 'lucide-react';
import { reviewService } from '../services/reviewService';
import { catalogService } from '../services/firestore';
import { useAuth } from '../contexts/AuthContext';
import PostCard from '../components/PostCard';
import EditPostModal from '../components/EditPostModal';
import CreatePostModal from '../components/CreatePostModal';
import MetaAdReview from '../components/MetaAdReview';

const AGENTS_LIST = [
  { id: 'linkedin-manager', label: 'LinkedIn', icon: Globe, color: 'blue' },
  { id: 'facebook-manager', label: 'Facebook', icon: Users, color: 'indigo' },
  { id: 'instagram-manager', label: 'Instagram', icon: Camera, color: 'pink' },
  { id: 'meta-ad-manager', label: 'Meta Ads', icon: ShieldCheck, color: 'indigo' },
  { id: 'email-manager', label: 'Email', icon: Mail, color: 'emerald' }
];

const STATUS_TABS = [
  { id: 'all', label: 'All Posts' },
  { id: 'pending', label: 'Draft' },
  { id: 'approved', label: 'Approved' },
  { id: 'completed', label: 'Published' },
  { id: 'rejected', label: 'Rejected' }
];

export default function ReviewCenter() {
  const { agentId: urlAgentId } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  // Current active agent (defaults to first agent or URL param)
  const [activeAgentId, setActiveAgentId] = useState(urlAgentId || AGENTS_LIST[0].id);

  // Stats and data
  const [agents, setAgents] = useState([]);
  const [stats, setStats] = useState({});
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serviceReady, setServiceReady] = useState(false);
  const [error, setError] = useState(null);

  // Sub-filters
  const [activeTab, setActiveTab] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [accounts, setAccounts] = useState(new Map());
  const [dateRangeType, setDateRangeType] = useState('any');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Modals
  const [editingPost, setEditingPost] = useState(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Initialize service and load global stats + agent info
  const loadInitialData = useCallback(async () => {
    try {
      await reviewService.init(currentUser.uid);
      setServiceReady(true);
      const [statsData, agentsData] = await Promise.all([
        reviewService.getStats(),
        catalogService.getAgents()
      ]);
      setStats(statsData);
      setAgents(agentsData);
    } catch (err) {
      console.error('Failed to load initial review data', err);
    }
  }, [currentUser]);

  // Fetch posts for the active agent and status
  const fetchPosts = useCallback(async (agentId, status) => {
    if (!serviceReady) return;
    try {
      setLoading(true);
      const data = await reviewService.getPosts(agentId, status);
      setPosts(data);

      const accountsMap = new Map();
      data.forEach(p => {
        if (p.targetUrn) {
          accountsMap.set(p.targetUrn, p.targetName || 'Unnamed Channel');
        }
      });
      setAccounts(accountsMap);
      setError(null);
    } catch (err) {
      console.error('Failed to fetch posts', err);
      setError('Failed to synchronize with the review system.');
    } finally {
      setLoading(false);
    }
  }, [serviceReady]);

  // Sync state with URL and trigger loads
  useEffect(() => {
    if (currentUser) {
      loadInitialData();
    }
  }, [currentUser, loadInitialData]);

  useEffect(() => {
    if (urlAgentId && urlAgentId !== activeAgentId) {
      setActiveAgentId(urlAgentId);
    }
  }, [urlAgentId, activeAgentId]);

  useEffect(() => {
    if (currentUser && activeAgentId && serviceReady) {
      fetchPosts(activeAgentId, activeTab);
    }
  }, [currentUser, activeAgentId, activeTab, fetchPosts, serviceReady]);

  const handleAgentSwitch = (id) => {
    setActiveAgentId(id);
    navigate(`/review/${id}`);
  };

  const handleApprove = async (postId) => {
    try {
      await reviewService.approvePost(activeAgentId, postId, 'approve');
      fetchPosts(activeAgentId, activeTab);
      loadInitialData();
    } catch (err) {
      alert('Approval failed: ' + err.message);
    }
  };

  const handleMoveToPending = async (postId) => {
    try {
      await reviewService.approvePost(activeAgentId, postId, 'pending');
      fetchPosts(activeAgentId, activeTab);
      loadInitialData();
    } catch (err) {
      alert('Action failed: ' + err.message);
    }
  };

  const handleDelete = async (postId) => {
    if (!confirm('Are you sure you want to permanently delete this post?')) return;
    try {
      await reviewService.deletePost(activeAgentId, postId);
      fetchPosts(activeAgentId, activeTab);
      loadInitialData();
    } catch (err) {
      alert('Delete failed: ' + err.message);
    }
  };

  const handleUpdate = async (postId, data) => {
    try {
      await reviewService.updatePost(activeAgentId, postId, data);
      fetchPosts(activeAgentId, activeTab);
    } catch (err) {
      alert('Update failed: ' + err.message);
      throw err;
    }
  };

  const handleCreate = async (data) => {
    try {
      await reviewService.createPost(activeAgentId, data);
      fetchPosts(activeAgentId, activeTab);
      loadInitialData();
    } catch (err) {
      alert('Creation failed: ' + err.message);
      throw err;
    }
  };

  const handleDeleteAllMatching = async () => {
    const filtered = posts.filter(p => accountFilter === 'all' || p.targetUrn === accountFilter);
    if (filtered.length === 0) return;
    if (!confirm(`Permanently delete ALL ${filtered.length} matching posts?`)) return;

    try {
      await reviewService.batchDelete(activeAgentId, filtered.map(p => p.id));
      fetchPosts(activeAgentId, activeTab);
      loadInitialData();
    } catch (err) {
      alert('Batch delete failed: ' + err.message);
    }
  };

  const searchParams = new URLSearchParams(window.location.search);
  const trackIdFilter = searchParams.get('trackId') || searchParams.get('search') || searchParams.get('postId');

  const checkDateMatch = useCallback((postDateStr) => {
    if (dateRangeType === 'any') return true;
    if (!postDateStr) return false;

    const postDate = new Date(postDateStr);
    const postTime = postDate.getTime();

    const parseLocalDate = (dateStr, isEnd = false) => {
      if (!dateStr) return null;
      const [year, month, day] = dateStr.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      if (isEnd) {
        date.setHours(23, 59, 59, 999);
      } else {
        date.setHours(0, 0, 0, 0);
      }
      return date.getTime();
    };

    const now = new Date();
    const getStartOfDay = (d) => {
      const date = new Date(d);
      date.setHours(0, 0, 0, 0);
      return date.getTime();
    };
    const getEndOfDay = (d) => {
      const date = new Date(d);
      date.setHours(23, 59, 59, 999);
      return date.getTime();
    };

    const todayStart = getStartOfDay(now);
    const todayEnd = getEndOfDay(now);
    const oneDayMs = 24 * 60 * 60 * 1000;

    switch (dateRangeType) {
      case 'today':
        return postTime >= todayStart && postTime <= todayEnd;
      case 'yesterday':
        return postTime >= todayStart - oneDayMs && postTime <= todayEnd - oneDayMs;
      case 'tomorrow':
        return postTime >= todayStart + oneDayMs && postTime <= todayEnd + oneDayMs;
      case 'last7':
        return postTime >= todayStart - 6 * oneDayMs && postTime <= todayEnd;
      case 'next7':
        return postTime >= todayStart && postTime <= todayEnd + 6 * oneDayMs;
      case 'custom': {
        const startLimit = parseLocalDate(customStartDate);
        const endLimit = parseLocalDate(customEndDate, true);
        if (startLimit && postTime < startLimit) return false;
        if (endLimit && postTime > endLimit) return false;
        return true;
      }
      default:
        return true;
    }
  }, [dateRangeType, customStartDate, customEndDate]);

  const filteredPosts = posts.filter(p => {
    const matchesAccount = accountFilter === 'all' || p.targetUrn === accountFilter;
    const matchesTrack = !trackIdFilter || 
      p.id === trackIdFilter || 
      (p.taskId && p.taskId === trackIdFilter) || 
      (p.metadata?.parent_mission_id && p.metadata?.parent_mission_id === trackIdFilter) ||
      (p.parent_mission_id && p.parent_mission_id === trackIdFilter);
    
    const postDateStr = p.scheduledAt || p.createdAt || p.publishedAt;
    const matchesDate = checkDateMatch(postDateStr);

    return matchesAccount && matchesTrack && matchesDate;
  });

  const activeAgentRaw = AGENTS_LIST.find(a => a.id === activeAgentId) || AGENTS_LIST[0];
  const activeAgent = {
    ...activeAgentRaw,
    label: activeAgentRaw.id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
  };

  const colors = {
    blue: 'border-blue-500 text-blue-600',
    indigo: 'border-indigo-500 text-indigo-600',
    pink: 'border-pink-500 text-pink-600',
    emerald: 'border-emerald-500 text-emerald-600'
  };

  return (
    <div className="mx-auto space-y-2">
      <header className="space-y-4">
        <h1 className="text-5xl font-black text-slate-900 flex items-center gap-3">
          <ShieldCheck className="text-brand-primary" /> Review Center
        </h1>
        <p className="text-slate-400 text-lg max-w-3xl font-medium leading-relaxed">
          Synchronized oversight for all agent communications.
        </p>
      </header>

      {/* Main Tab Bar */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 mt-6 border-b border-slate-100 px-1">
        {AGENTS_LIST.map((agent) => {
          const isActive = activeAgentId === agent.id;
          const pendingCount = stats[agent.id] || 0;
          const agentData = agents.find(a => a.id === agent.id);

          return (
            <button
              key={agent.id}
              onClick={() => handleAgentSwitch(agent.id)}
              className={`min-w-[200px] h-32 flex items-end gap-4 px-6 py-4 transition-all relative border-b-4 ${isActive
                ? 'border-brand-primary text-slate-900 bg-white/50 '
                : 'border-transparent text-slate-500 hover:text-slate-600'
                }`}
            >
              <div className="w-20 flex justify-center items-center shrink-0">
                <div className={`rounded-2xl overflow-hidden flex items-center justify-center transition-all duration-300 ${isActive
                  ? 'w-20 h-26 border-none scale-110'
                  : 'w-[50px] h-[86px]'
                  }`}>
                  {agentData?.imageUrl ? (
                    <img src={agentData.imageUrl} className="w-full h-full object-cover" alt={agent.label} />
                  ) : (
                    <div className="w-full h-full bg-slate-50 flex items-center justify-center text-slate-300">
                      <Bot size={isActive ? 32 : 20} strokeWidth={isActive ? 1.5 : 2} />
                    </div>
                  )}
                </div>
              </div>
              <div className={` transition-all duration-300 ${isActive ? "text-left mb-6" : "text-left mb-1"}`}>
                <p className="text-sm font-bold tracking-tight">
                  {agent.id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
                </p>
                {pendingCount > 0 && (
                  <span className={`text-[10px] font-bold uppercase tracking-widest ${isActive ? 'text-brand-primary' : 'text-slate-400'}`}>
                    {pendingCount} Draft
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col lg:flex-row gap-8 p-8 bg-white rounded-3xl border border-slate-200 shadow-sm">
        {activeAgentId === 'meta-ad-manager' ? (
          <div className="flex-1 flex justify-center py-4">
            <MetaAdReview currentUser={currentUser} />
          </div>
        ) : (
          <>
            {/* Left Sidebar: Sub-filters */}
            <aside className="lg:w-64 space-y-8 sticky top-8 self-start">
              <div className="space-y-2">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 ml-1">Channel Selection</p>
                  <div className="relative">
                    <select
                      value={accountFilter}
                      onChange={(e) => setAccountFilter(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 rounded-xl pl-4 pr-10 py-3 text-xs font-bold text-slate-600 focus:outline-none appearance-none cursor-pointer"
                    >
                      <option value="all">All Channels</option>
                      {[...accounts.entries()].map(([urn, name]) => (
                        <option key={urn} value={urn}>{name}</option>
                      ))}
                    </select>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                      <ChevronDown size={14} />
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-50">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 ml-1">Status Filter</p>
                  <div className="relative">
                    <select
                      value={activeTab}
                      onChange={(e) => setActiveTab(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 rounded-xl pl-4 pr-10 py-3 text-xs font-bold text-slate-600 focus:outline-none appearance-none cursor-pointer"
                    >
                      {STATUS_TABS.map(tab => (
                        <option key={tab.id} value={tab.id}>{tab.label}</option>
                      ))}
                    </select>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                      <ChevronDown size={14} />
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t border-slate-50">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 ml-1">Date Range</p>
                  <div className="relative">
                    <select
                      value={dateRangeType}
                      onChange={(e) => setDateRangeType(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 rounded-xl pl-4 pr-10 py-3 text-xs font-bold text-slate-600 focus:outline-none appearance-none cursor-pointer"
                    >
                      <option value="any">Any Date</option>
                      <option value="today">Today</option>
                      <option value="yesterday">Yesterday</option>
                      <option value="tomorrow">Tomorrow</option>
                      <option value="last7">Last 7 Days</option>
                      <option value="next7">Next 7 Days</option>
                      <option value="custom">Custom Range</option>
                    </select>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                      <ChevronDown size={14} />
                    </div>
                  </div>

                  {dateRangeType === 'custom' && (
                    <div className="space-y-3 mt-4 p-4 bg-slate-50/50 rounded-xl border border-slate-100 animate-in slide-in-from-top-2 duration-200">
                      <div>
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block mb-1">Start Date</label>
                        <input
                          type="date"
                          value={customStartDate}
                          onChange={(e) => setCustomStartDate(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-600 focus:outline-none focus:border-brand-primary"
                        />
                      </div>
                      <div>
                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider block mb-1">End Date</label>
                        <input
                          type="date"
                          value={customEndDate}
                          onChange={(e) => setCustomEndDate(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-600 focus:outline-none focus:border-brand-primary"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-6 border-t border-slate-50 space-y-3">
                  <button
                    onClick={() => setIsCreateOpen(true)}
                    className="w-full py-4 bg-brand-primary text-white font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-emerald-700 transition-all shadow-lg shadow-brand-primary/20 flex items-center justify-center gap-2"
                  >
                    <Plus size={14} /> Create Post
                  </button>

                  {filteredPosts.length > 0 && (
                    <button
                      onClick={handleDeleteAllMatching}
                      className="w-full py-3 bg-red-50 text-red-500 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-red-100 transition-all flex items-center justify-center gap-2"
                    >
                      <Trash2 size={14} /> Delete Posts
                    </button>
                  )}
                </div>
              </div>
            </aside>

            {/* Main Content Area */}
            <main className="flex-1 flex flex-col items-center space-y-8">
              <div className={`w-full ${activeAgentId === 'instagram-manager' ? 'max-w-[880px]' : 'max-w-[680px]'} space-y-8`}>
                {trackIdFilter && (
                  <div className="p-4 bg-brand-primary/10 border border-brand-primary/20 rounded-2xl flex items-center justify-between text-slate-700 animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="flex items-center gap-2">
                      <Bot className="text-brand-primary animate-pulse" size={18} />
                      <span className="text-xs font-bold">
                        Currently filtered to show only post <strong>{trackIdFilter}</strong>.
                      </span>
                    </div>
                    <button
                      onClick={() => navigate(`/review/${activeAgentId}`)}
                      className="text-brand-primary hover:text-emerald-700 text-xs font-black uppercase tracking-widest cursor-pointer ml-4"
                    >
                      Clear Filter
                    </button>
                  </div>
                )}

                {error && (
                  <div className="p-6 bg-red-50 border border-red-100 rounded-3xl flex items-start gap-4">
                    <AlertCircle className="text-red-500 shrink-0 mt-1" size={20} />
                    <div>
                      <h3 className="font-bold text-red-900 text-sm">Synchronization Error</h3>
                      <p className="text-red-700 text-xs mt-1">{error}</p>
                    </div>
                  </div>
                )}

                {loading ? (
                  <div className="py-32 text-center bg-white">
                    <div className="inline-block animate-spin text-brand-primary mb-6">
                      <Loader2 size={48} />
                    </div>
                    <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Scanning Frequencies...</p>
                  </div>
                ) : filteredPosts.length === 0 ? (
                  <div className="py-32 bg-white  text-center space-y-6 animate-in fade-in zoom-in-95 duration-500">
                    <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto text-slate-200">
                      <CheckCircle2 size={40} />
                    </div>
                    <div>
                      <p className="text-slate-900 font-black uppercase tracking-widest text-base">All Clear</p>
                      <p className="text-slate-400 text-sm font-medium"></p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between text-[10px] font-black text-slate-400 uppercase tracking-widest px-2 w-full">
                      <div className="flex items-center gap-2">
                        <LayoutGrid size={14} /> {filteredPosts.length} matches in {activeAgent.label}
                      </div>
                    </div>
                    <div className="grid gap-6">
                      {filteredPosts.map(post => (
                        <PostCard
                          key={post.id}
                          post={post}
                          onApprove={handleApprove}
                          onDelete={handleDelete}
                          onEdit={(p) => setEditingPost(p)}
                          onMoveToPending={handleMoveToPending}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </main>
          </>
        )}
      </div >

      {/* Modals */}
      < EditPostModal
        isOpen={!!editingPost
        }
        onClose={() => setEditingPost(null)}
        onSave={handleUpdate}
        post={editingPost}
      />

      <CreatePostModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreate={handleCreate}
        agentLabel={activeAgent.label}
      />
    </div >
  );
}
