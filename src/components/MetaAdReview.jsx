import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  ExternalLink, 
  Power, 
  Loader2, 
  AlertCircle, 
  TrendingUp, 
  CheckCircle2, 
  HelpCircle,
  Clock,
  Briefcase
} from 'lucide-react';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, getDocs, orderBy } from 'firebase/firestore';
import { COLLECTIONS } from '../constants/dbPaths';

export default function MetaAdReview({ currentUser }) {
  const [accessToken, setAccessToken] = useState('');
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [campaignStates, setCampaignStates] = useState({});
  const [actionLoading, setActionLoading] = useState({});
  const [error, setError] = useState(null);

  // 1. Fetch Meta Access Token directly from Firestore
  useEffect(() => {
    if (!currentUser?.uid) return;
    const authsRef = collection(db, `artifacts/clwhq-001/userAuthorizations/${currentUser.uid}/providers`);
    const unsubscribe = onSnapshot(authsRef, (snapshot) => {
      snapshot.forEach(doc => {
        const data = doc.data();
        if (doc.id === 'facebook' && data.credentials) {
          const token = data.credentials.meta_ad_automation_access_token || data.credentials.META_AD_AUTOMATION_ACCESS_TOKEN;
          if (token) setAccessToken(token);
        }
      });
    });
    return () => unsubscribe();
  }, [currentUser]);

  // 2. Fetch Tasks of meta-ad-manager Agent
  useEffect(() => {
    if (!currentUser?.uid) return;
    const tasksRef = collection(db, COLLECTIONS.TASKS);
    const q = query(
      tasksRef, 
      where('ownerId', '==', currentUser.uid),
      where('agentId', '==', 'meta-ad-manager')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const taskList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      taskList.sort((a, b) => (b.startTime?.seconds || 0) - (a.startTime?.seconds || 0));
      setTasks(taskList);
      setLoading(false);
    }, (err) => {
      console.error("Failed to load tasks:", err);
      setError("Failed to synchronize campaign tasks.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // 3. Resolve Campaign IDs from comments in real-time
  useEffect(() => {
    if (tasks.length === 0) return;

    tasks.forEach(task => {
      if (campaignStates[task.id]?.campaignId) return; // already resolved

      const commentsRef = collection(db, COLLECTIONS.TASKS, task.id, 'comments');
      const commentsQuery = query(commentsRef, orderBy('timestamp', 'asc'));
      
      getDocs(commentsQuery).then((snap) => {
        let resolvedId = '';
        let resolvedAdSetId = '';
        let resolvedAdId = '';
        let resolvedUrl = '';

        snap.forEach(doc => {
          const content = doc.data().content || '';
          
          // Regex extraction
          const idMatch = content.match(/Campaign ID:\s*(\d+)/) || content.match(/selected_campaign_ids=(\d+)/);
          const adSetMatch = content.match(/Ad Set ID:\s*(\d+)/);
          const adMatch = content.match(/Ad ID:\s*(\d+)/);
          const urlMatch = content.match(/(https?:\/\/adsmanager\.facebook\.com[^\s]+)/);

          if (idMatch && idMatch[1]) resolvedId = idMatch[1];
          if (adSetMatch && adSetMatch[1]) resolvedAdSetId = adSetMatch[1];
          if (adMatch && adMatch[1]) resolvedAdId = adMatch[1];
          if (urlMatch && urlMatch[1]) resolvedUrl = urlMatch[1];
        });

        // Fallback to task metadata
        if (!resolvedId && task.metadata?.campaignId) resolvedId = task.metadata.campaignId;
        if (!resolvedUrl && task.metadata?.campaignUrl) resolvedUrl = task.metadata.campaignUrl;

        if (resolvedId) {
          setCampaignStates(prev => ({
            ...prev,
            [task.id]: {
              ...prev[task.id],
              campaignId: resolvedId,
              adSetId: resolvedAdSetId,
              adId: resolvedAdId,
              campaignUrl: resolvedUrl || `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=411964404509558&selected_campaign_ids=${resolvedId}`
            }
          }));
        }
      }).catch(err => console.error("Error reading comments:", err));
    });
  }, [tasks]);

  // 4. Fetch live Meta campaign status in real-time from Graph API
  useEffect(() => {
    if (!accessToken) return;

    Object.entries(campaignStates).forEach(([taskId, state]) => {
      if (state.campaignId && !state.fetched) {
        fetchLiveCampaignStatus(taskId, state.campaignId);
      }
    });
  }, [campaignStates, accessToken]);

  const fetchLiveCampaignStatus = async (taskId, campaignId) => {
    try {
      const url = `https://graph.facebook.com/v19.0/${campaignId}?fields=status,name,daily_budget,objective,buying_type&access_token=${accessToken}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Live status lookup failed');
      const data = await res.json();
      
      setCampaignStates(prev => ({
        ...prev,
        [taskId]: {
          ...prev[taskId],
          fetched: true,
          liveStatus: data.status, // ACTIVE or PAUSED
          liveName: data.name,
          liveBudget: data.daily_budget ? (parseFloat(data.daily_budget) / 100) : null,
          liveObjective: data.objective,
          liveBuyingType: data.buying_type
        }
      }));
    } catch (err) {
      console.warn(`Failed to fetch live status for campaign ${campaignId}:`, err.message);
      // Fallback: assume PAUSED/mock state
      setCampaignStates(prev => ({
        ...prev,
        [taskId]: {
          ...prev[taskId],
          fetched: true,
          liveStatus: prev[taskId]?.liveStatus || 'PAUSED'
        }
      }));
    }
  };

  // 5. Toggle Campaign Status on Meta
  const toggleCampaignStatus = async (taskId, campaignId, currentStatus) => {
    if (!accessToken) {
      alert("Missing authorized access token. Please reconnect your account.");
      return;
    }

    const nextStatus = currentStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    
    try {
      setActionLoading(prev => ({ ...prev, [taskId]: true }));
      
      const url = `https://graph.facebook.com/v19.0/${campaignId}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          status: nextStatus,
          access_token: accessToken
        })
      });

      const responseJson = await res.json();
      if (res.ok && responseJson.success) {
        // Refresh status
        await fetchLiveCampaignStatus(taskId, campaignId);
      } else {
        throw new Error(responseJson.error?.message || "Meta API Mutation failed");
      }
    } catch (err) {
      console.error("Status update error:", err);
      alert(`Failed to update campaign status: ${err.message}`);
    } finally {
      setActionLoading(prev => ({ ...prev, [taskId]: false }));
    }
  };

  return (
    <div className="w-full max-w-4xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Title Header Section */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-6">
        <div className="space-y-1">
          <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
            <ShieldCheck className="text-brand-primary" size={22} /> Meta Ads Campaigns
          </h2>
          <p className="text-xs text-slate-400 font-medium">Real-time Campaign, Ad Set, and Ad Management dashboard.</p>
        </div>
        <div className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 flex items-center gap-2 text-xs font-bold text-slate-500">
          <Briefcase size={14} className="text-slate-400" />
          <span>Active Token: </span>
          <span className={accessToken ? "text-emerald-500" : "text-amber-500"}>
            {accessToken ? "Connected" : "Disconnected"}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-100 rounded-2xl flex items-start gap-3">
          <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={16} />
          <div className="text-xs font-bold text-red-700">{error}</div>
        </div>
      )}

      {loading ? (
        <div className="py-24 text-center">
          <Loader2 className="animate-spin text-brand-primary mx-auto mb-4" size={32} />
          <p className="text-xs font-black uppercase tracking-widest text-slate-400">Loading campaign pipelines...</p>
        </div>
      ) : tasks.length === 0 ? (
        <div className="py-24 text-center bg-slate-50/30 border border-slate-100 rounded-3xl space-y-4">
          <HelpCircle className="text-slate-300 mx-auto" size={48} />
          <div className="space-y-1">
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">No Campaigns Registered</h3>
            <p className="text-xs text-slate-400 font-medium max-w-sm mx-auto">Deploy a campaign using the meta-ad-manager agent inside the Taskforce page to begin.</p>
          </div>
        </div>
      ) : (
        <div className="grid gap-6">
          {tasks.map(task => {
            const state = campaignStates[task.id] || {};
            const isLive = state.liveStatus === 'ACTIVE';
            const campaignId = state.campaignId;
            const isLoading = actionLoading[task.id];

            return (
              <div 
                key={task.id} 
                className="bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-all p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
              >
                {/* Campaign Info Block */}
                <div className="space-y-3 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[9px] font-black text-slate-300 uppercase tracking-wider">#OP-{task.id.slice(-4).toUpperCase()}</span>
                    <span className="h-3 w-px bg-slate-200" />
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight truncate max-w-[180px]">
                      {state.liveObjective || task.metadata?.objective || "OUTCOME_LEADS"}
                    </span>
                  </div>

                  <h3 className="text-lg font-black text-slate-900 tracking-tight leading-tight truncate">
                    {state.liveName || task.title}
                  </h3>

                  {/* IDs and Connections Details */}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-2 pt-1.5 text-[11px] font-medium text-slate-500">
                    <div className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                      <span className="truncate">Campaign: <strong className="font-bold text-slate-800">{campaignId || "Syncing..."}</strong></span>
                    </div>
                    {state.adSetId && (
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                        <span className="truncate">Ad Set: <strong className="font-bold text-slate-800">{state.adSetId}</strong></span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                      <span>Budget: <strong className="font-bold text-slate-800">
                        {state.liveBudget ? `${state.liveBudget.toLocaleString()} INR` : 'Default'}
                      </strong></span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                      <span>Start Date: <strong className="font-bold text-slate-800">Tomorrow</strong></span>
                    </div>
                  </div>
                </div>

                {/* Status Indicator & Actions Block */}
                <div className="flex flex-row md:flex-col items-center md:items-end justify-between w-full md:w-auto gap-4 shrink-0 pt-4 md:pt-0 border-t md:border-t-0 border-slate-50">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Live Status:</span>
                    {campaignId ? (
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider transition-all duration-300 ${
                        isLive 
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/10 animate-pulse'
                          : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        {state.liveStatus || "Syncing..."}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider bg-slate-50 text-slate-400 ring-1 ring-inset ring-slate-600/10">
                        Pending
                      </span>
                    )}
                  </div>

                  {campaignId && (
                    <div className="flex items-center gap-2">
                      {/* Direct Ads Manager Link */}
                      <a
                        href={state.campaignUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl transition-all border border-slate-150 flex items-center justify-center"
                        title="Open in Meta Ads Manager"
                      >
                        <ExternalLink size={16} />
                      </a>

                      {/* Interactive Activate/Pause Toggle Button */}
                      <button
                        onClick={() => toggleCampaignStatus(task.id, campaignId, state.liveStatus)}
                        disabled={isLoading || !accessToken}
                        className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-300 flex items-center gap-2 disabled:opacity-50 ${
                          isLive 
                            ? 'bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100'
                            : 'bg-emerald-800 text-white shadow-lg shadow-emerald-800/10 hover:scale-[1.03] hover:bg-emerald-700'
                        }`}
                      >
                        {isLoading ? (
                          <Loader2 className="animate-spin" size={14} />
                        ) : (
                          <Power size={14} />
                        )}
                        <span>{isLive ? "Pause" : "Activate"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
