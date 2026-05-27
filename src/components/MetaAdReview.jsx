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
  Briefcase,
  Layers,
  Target,
  Calendar,
  Sparkles,
  Smartphone,
  Info,
  MapPin,
  Users,
  Compass,
  Check,
  ChevronDown,
  ChevronUp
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
  const [expandedTasks, setExpandedTasks] = useState({});
  const [error, setError] = useState(null);

  // Reusable skeletal loading placeholder helper
  const renderSkeleton = (widthClass = 'w-full', heightClass = 'h-4', roundedClass = 'rounded-md') => (
    <div className={`bg-slate-200 animate-pulse ${roundedClass} ${widthClass} ${heightClass}`} />
  );

  // 1. Fetch Meta Access Token directly from Firestore
  useEffect(() => {
    if (!currentUser?.uid) return;
    const authsRef = collection(db, `artifacts/clwhq-001/userAuthorizations/${currentUser.uid}/providers`);
    const unsubscribe = onSnapshot(authsRef, (snapshot) => {
      snapshot.forEach(doc => {
        const data = doc.data();
        if ((doc.id === 'facebook' || doc.id === 'meta_ad_automation') && data.credentials) {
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
      
      // Auto-expand the first task by default
      if (taskList.length > 0) {
        setExpandedTasks(prev => ({ [taskList[0].id]: true, ...prev }));
      }
    }, (err) => {
      console.error("Failed to load tasks:", err);
      setError("Failed to synchronize campaign tasks.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // 3. Helper to generate realistic sandboxed mock/fallback details matching the prompt
  const generateMockDetails = (task) => {
    const desc = task.description || '';
    const title = task.title || '';
    
    let objective = 'Lead Generation (OUTCOME_LEADS)';
    let budget = '$10 / Day';
    let budgetStrategy = 'Advantage+ Campaign Budget (CBO)';
    let locations = 'United States (US)';
    let ageGender = '18 - 65+ • Both Genders';
    let interests = ['Small Business Owners', 'Entrepreneurship', 'Business Decision Makers'];
    let placements = 'Advantage+ Placements (Recommended)';
    let startDate = 'Tomorrow (Scheduled)';
    let endDate = 'Continuous Delivery';
    let adCopy = 'Upgrade your business operations with high-performance tech. Certified refurbished MacBooks starting at low daily rates, complete with a 1-year warranty and free shipping.';
    let adHeadline = 'Upgrade Your Business Tech - Save 40%';
    let adCta = 'SIGN_UP';
    let adLink = 'https://reeligo.com/business';

    // Contextual updates based on keywords
    if (desc.toLowerCase().includes('lead') || title.toLowerCase().includes('lead')) {
      objective = 'Lead Generation (OUTCOME_LEADS)';
      adCta = 'SIGN_UP';
    } else if (desc.toLowerCase().includes('traffic') || title.toLowerCase().includes('traffic')) {
      objective = 'Traffic (OUTCOME_TRAFFIC)';
      adCta = 'LEARN_MORE';
    }

    if (desc.toLowerCase().includes('student') || title.toLowerCase().includes('student')) {
      interests = ['Students', 'Higher Education', 'College & University'];
      adCopy = 'Back to school made affordable! Grab a lightweight MacBook Air M1 starting at unbeatable prices. Fast shipping and warranty included.';
      adHeadline = 'Perfect Student MacBooks - Warranty Included';
      adLink = 'https://reeligo.com/students';
      ageGender = '18 - 25 • Both Genders';
    } else if (desc.toLowerCase().includes('owner') || desc.toLowerCase().includes('business')) {
      interests = ['Small Business Owners', 'Entrepreneurship', 'Business Decision Makers'];
      adCopy = 'Upgrade your business tech infrastructure without paying premium prices. Certified refurbished M1 MacBooks with full invoicing and tax savings.';
      adHeadline = 'Scale Your Business Tech - 1 Year Warranty';
    }

    // Match budget
    const budgetMatch = desc.match(/budget:\s*([^\n]+)/i) || desc.match(/budget\s*([^\n]+)/i);
    if (budgetMatch && budgetMatch[1]) {
      budget = budgetMatch[1].trim();
    }

    // Match date
    const startMatch = desc.match(/start date:\s*([^\n]+)/i) || desc.match(/date:\s*([^\n]+)/i);
    if (startMatch && startMatch[1]) {
      startDate = startMatch[1].trim() + ' (Scheduled)';
    }
    const durationMatch = desc.match(/duration:\s*([^\n]+)/i) || desc.match(/duration\s*([^\n]+)/i);
    if (durationMatch && durationMatch[1]) {
      endDate = `Ends after ${durationMatch[1].trim()}`;
    }

    return {
      fetched: false,
      liveStatus: 'PAUSED',
      liveName: task.title || 'Meta Ads Campaign',
      objective,
      budget,
      budgetStrategy,
      locations,
      ageGender,
      interests,
      placements,
      startDate,
      endDate,
      adCopy,
      adHeadline,
      adCta,
      adLink,
      isSandbox: true
    };
  };

  // 4. Resolve Campaign IDs — prefer structured campaignData field, fall back to comment parsing
  useEffect(() => {
    if (tasks.length === 0) return;

    tasks.forEach(task => {
      if (campaignStates[task.id]?.resolved) return; // already resolved

      // --- PRIMARY: Read from structured campaignData field (written by index.js interceptor) ---
      if (task.campaignData && task.campaignData.campaignId) {
        const cd = task.campaignData;
        const numericActId = (cd.adAccountId || '').replace('act_', '');
        const defaultUrl = numericActId
          ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${numericActId}&selected_campaign_ids=${cd.campaignId}`
          : cd.adsManagerUrl || '';

        const targeting = cd.adSet || {};
        const genderLabel = !targeting.genders || targeting.genders === 'Both'
          ? 'Both Genders'
          : targeting.genders;

        const formattedBudget = cd.campaign?.budgetType === 'lifetime'
          ? `${(cd.campaign.budgetAmount || 0).toLocaleString()} ${cd.campaign.currency || 'USD'} (Lifetime)`
          : `${(cd.campaign.budgetAmount || 0).toLocaleString()} ${cd.campaign.currency || 'USD'} / Day`;

        const budgetStrategy = cd.campaign?.budgetType === 'lifetime'
          ? 'Lifetime Budget (Fixed Total Spend)'
          : 'Daily Budget (Continuous Delivery)';

        const startDate = targeting.startDate || 'Immediate';
        const endDate = targeting.endDate || (cd.campaign?.budgetType === 'lifetime' ? '30 days from launch' : 'Continuous (No End Date)');

        setCampaignStates(prev => ({
          ...prev,
          [task.id]: {
            resolved: true,
            isSandbox: false,
            loadingLiveDetails: false,
            fetched: true,
            // IDs
            campaignId: cd.campaignId,
            adSetId: cd.adSetId,
            creativeId: cd.creativeId,
            adId: cd.adId,
            campaignUrl: cd.adsManagerUrl || defaultUrl,
            // Campaign
            liveStatus: cd.campaign?.status || 'PAUSED',
            liveName: cd.campaign?.name || task.title,
            objective: (cd.campaign?.objective || '').replace(/_/g, ' '),
            budget: formattedBudget,
            budgetStrategy,
            // Ad Set
            locations: (targeting.countries || ['US']).join(', '),
            ageGender: `${targeting.ageMin || 18} - ${targeting.ageMax || 65} \u2022 ${genderLabel}`,
            interests: targeting.interests || [],
            placements: targeting.placements || 'Advantage+ Placements (Recommended)',
            optimizationGoal: targeting.optimizationGoal || '',
            startDate,
            endDate,
            // Creative
            adCopy: cd.creative?.adCopy || '',
            adHeadline: cd.creative?.headline || '',
            adCta: cd.creative?.cta || 'LEARN_MORE',
            adLink: cd.creative?.destinationUrl || '',
            imageUrl: cd.creative?.imageUrl || null,
            adFormat: cd.creative?.format || 'single_image',
            formatRationale: cd.formatRationale || '',
            // Brand name from campaign name (first segment)
            brandName: (cd.campaign?.name || '').split(' ')[0] || 'Brand'
          }
        }));
        return;
      }

      // --- FALLBACK: Parse from task comments (legacy / backward compat) ---
      const commentsRef = collection(db, COLLECTIONS.TASKS, task.id, 'comments');
      const commentsQuery = query(commentsRef, orderBy('timestamp', 'asc'));

      getDocs(commentsQuery).then((snap) => {
        let resolvedId = '';
        let resolvedAdSetId = '';
        let resolvedAdId = '';
        let resolvedUrl = '';

        snap.forEach(doc => {
          const content = doc.data().content || '';

          const idMatch = content.match(/Campaign ID:\s*(\d+)/) || content.match(/selected_campaign_ids=(\d+)/);
          const adSetMatch = content.match(/Ad Set ID:\s*(\d+)/) || content.match(/Ad Set[:\s]+`?(\d+)/);
          const adMatch = content.match(/Ad ID:\s*(\d+)/) || content.match(/Ad[:\s]+`?(\d+)/);
          const urlMatch = content.match(/(https?:\/\/adsmanager\.facebook\.com[^\s]+)/);

          if (idMatch && idMatch[1]) resolvedId = idMatch[1];
          if (adSetMatch && adSetMatch[1]) resolvedAdSetId = adSetMatch[1];
          if (adMatch && adMatch[1]) resolvedAdId = adMatch[1];
          if (urlMatch && urlMatch[1]) resolvedUrl = urlMatch[1];
        });

        if (!resolvedId && task.metadata?.campaignId) resolvedId = task.metadata.campaignId;
        if (!resolvedUrl && task.metadata?.campaignUrl) resolvedUrl = task.metadata.campaignUrl;

        const sandboxDetails = generateMockDetails(task);

        if (resolvedId) {
          const isRealId = !resolvedId.startsWith('120205847');
          setCampaignStates(prev => ({
            ...prev,
            [task.id]: {
              ...sandboxDetails,
              campaignId: resolvedId,
              adSetId: resolvedAdSetId,
              adId: resolvedAdId,
              campaignUrl: resolvedUrl || `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=411964404509558&selected_campaign_ids=${resolvedId}`,
              resolved: true,
              isSandbox: !isRealId,
              loadingLiveDetails: isRealId
            }
          }));

          if (accessToken && isRealId) {
            fetchLiveCampaignDetails(task.id, resolvedId);
          }
        } else {
          setCampaignStates(prev => ({
            ...prev,
            [task.id]: { ...sandboxDetails, resolved: true, isSandbox: true, loadingLiveDetails: false }
          }));
        }
      }).catch(err => {
        console.error('Error reading comments:', err);
        setCampaignStates(prev => ({
          ...prev,
          [task.id]: { ...generateMockDetails(task), resolved: true, isSandbox: true }
        }));
      });
    });
  }, [tasks, accessToken]);

  // 5. Query complete Campaign, Ad Set, and Ad Creative hierarchy in real-time
  const fetchLiveCampaignDetails = async (taskId, campaignId) => {
    if (!accessToken) return;

    try {
      // Step A: Fetch Campaign
      const campUrl = `https://graph.facebook.com/v19.0/${campaignId}?fields=status,name,objective,daily_budget,lifetime_budget,buying_type,bid_strategy&access_token=${accessToken}`;
      const campRes = await fetch(campUrl);
      if (!campRes.ok) throw new Error('Live status lookup failed');
      const campData = await campRes.json();

      // Step B: Fetch Ad Sets
      const adsetsUrl = `https://graph.facebook.com/v19.0/${campaignId}/adsets?fields=name,targeting,status,start_time,end_time,optimization_goal,billing_event,promoted_object&access_token=${accessToken}`;
      const adsetsRes = await fetch(adsetsUrl);
      let adSetData = null;
      if (adsetsRes.ok) {
        const adsetJson = await adsetsRes.json();
        if (adsetJson.data && adsetJson.data.length > 0) {
          adSetData = adsetJson.data[0];
        }
      }

      // Step C: Fetch Ads and Creatives
      const adsUrl = `https://graph.facebook.com/v19.0/${campaignId}/ads?fields=name,creative{name,title,body,object_story_spec,image_url,thumbnail_url}&access_token=${accessToken}`;
      const adsRes = await fetch(adsUrl);
      let creativeData = null;
      if (adsRes.ok) {
        const adsJson = await adsRes.json();
        if (adsJson.data && adsJson.data.length > 0 && adsJson.data[0].creative) {
          creativeData = adsJson.data[0].creative;
        }
      }

      // Resolve budget strategy
      let budgetStrategy = 'Ad Set Budget (ABO)';
      if (campData.daily_budget || campData.lifetime_budget) {
        budgetStrategy = `Advantage+ Campaign Budget (CBO) • ${campData.bid_strategy === 'LOWEST_COST_WITHOUT_CAP' ? 'Lowest Cost' : campData.bid_strategy || 'Lowest Cost'}`;
      }

      // Format budget
      let formattedBudget = campData.daily_budget 
        ? `${(parseFloat(campData.daily_budget) / 100).toLocaleString()} INR / Day` 
        : campData.lifetime_budget 
          ? `${(parseFloat(campData.lifetime_budget) / 100).toLocaleString()} INR (Lifetime)`
          : 'Ad Set level budget';

      // Targeting details
      let locations = 'United States';
      let ageGender = '18 - 65+ • All Genders';
      let interests = ['Advantage+ Detailed Targeting'];
      let placements = 'Advantage+ Placements (Recommended)';

      if (adSetData && adSetData.targeting) {
        const t = adSetData.targeting;
        if (t.geo_locations && t.geo_locations.countries) {
          locations = t.geo_locations.countries.join(', ');
        }
        const minAge = t.min_age || 18;
        const maxAge = t.max_age || '65+';
        const genders = t.genders ? (t.genders.includes(1) && t.genders.includes(2) ? 'Both Genders' : t.genders.includes(1) ? 'Men Only' : 'Women Only') : 'All Genders';
        ageGender = `${minAge} - ${maxAge} • ${genders}`;

        if (t.flexible_spec && t.flexible_spec.length > 0) {
          interests = t.flexible_spec.flatMap(spec => (spec.interests || []).map(i => i.name));
        } else if (t.interests && t.interests.length > 0) {
          interests = t.interests.map(i => i.name);
        }

        if (t.publisher_platforms) {
          placements = t.publisher_platforms.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(', ');
        }
      }

      // Timeline details
      let startDate = adSetData?.start_time ? new Date(adSetData.start_time).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Immediate';
      let endDate = adSetData?.end_time ? new Date(adSetData.end_time).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Continuous (No End Date)';

      // Creative details
      let adCopy = creativeData?.body || 'Discover how we can supercharge your business goals!';
      let adHeadline = creativeData?.title || 'Upgrade Your Business Tech - Save 40%';
      let adCta = 'LEARN_MORE';
      let adLink = 'https://fb.me/';
      let imageUrl = creativeData?.image_url || creativeData?.thumbnail_url || null;

      if (creativeData?.object_story_spec?.link_data) {
        const ld = creativeData.object_story_spec.link_data;
        if (ld.message) adCopy = ld.message;
        if (ld.title) adHeadline = ld.title;
        if (ld.link) adLink = ld.link;
        if (ld.call_to_action?.type) {
          adCta = ld.call_to_action.type;
        }
      }

      setCampaignStates(prev => ({
        ...prev,
        [taskId]: {
          ...prev[taskId],
          fetched: true,
          liveStatus: campData.status,
          liveName: campData.name,
          objective: campData.objective.replace('_', ' '),
          budget: formattedBudget,
          budgetStrategy,
          locations,
          ageGender,
          interests,
          placements,
          startDate,
          endDate,
          adCopy,
          adHeadline,
          adCta,
          adLink,
          imageUrl,
          isSandbox: false,
          loadingLiveDetails: false // Finish loading!
        }
      }));

    } catch (err) {
      console.warn(`Failed to fetch deep campaign info for ${campaignId}:`, err.message);
      setCampaignStates(prev => ({
        ...prev,
        [taskId]: {
          ...prev[taskId],
          loadingLiveDetails: false // Finish loading on error!
        }
      }));
    }
  };

  // 6. Toggle Campaign Status on Meta
  const toggleCampaignStatus = async (taskId, campaignId, currentStatus, isSandbox) => {
    if (isSandbox) {
      // Safe sandbox mutation fallback
      setActionLoading(prev => ({ ...prev, [taskId]: true }));
      setTimeout(() => {
        const nextStatus = currentStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
        setCampaignStates(prev => ({
          ...prev,
          [taskId]: {
            ...prev[taskId],
            liveStatus: nextStatus
          }
        }));
        setActionLoading(prev => ({ ...prev, [taskId]: false }));
      }, 800);
      return;
    }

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
        await fetchLiveCampaignDetails(taskId, campaignId);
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

  const toggleExpand = (taskId) => {
    setExpandedTasks(prev => ({
      ...prev,
      [taskId]: !prev[taskId]
    }));
  };

  return (
    <div className="w-full max-w-5xl space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Title Header Section */}
      <div className="flex items-center justify-between border-b border-slate-100 pb-6">
        <div className="space-y-1">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
            <ShieldCheck className="text-brand-primary" size={26} /> Meta Ads Campaigns
          </h2>
          <p className="text-xs text-slate-400 font-medium">Verify structural campaign setups and instantly review configurations to catch AI hallucinations.</p>
        </div>
        <div className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 flex items-center gap-2 text-xs font-bold text-slate-500">
          <Briefcase size={14} className="text-slate-400" />
          <span>Active Token: </span>
          <span className={accessToken ? "text-emerald-500 font-black" : "text-amber-500 font-black"}>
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
          <p className="text-xs font-black uppercase tracking-widest text-slate-400">Loading campaign structures...</p>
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
            const isExpanded = !!expandedTasks[task.id];

            return (
              <div 
                key={task.id} 
                className="bg-white rounded-3xl border border-slate-200 shadow-sm hover:shadow-md transition-all overflow-hidden"
              >
                {/* Header Collapsible Trigger */}
                <div 
                  onClick={() => toggleExpand(task.id)}
                  className="p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/40 transition-all border-b border-slate-100"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">#OP-{task.id.slice(-6).toUpperCase()}</span>
                      <span className="h-3 w-px bg-slate-200" />
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest truncate max-w-[200px]">
                        {state.objective || "Lead Generation"}
                      </span>
                      {state.isSandbox && (
                        <>
                          <span className="h-3 w-px bg-slate-200" />
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-purple-50 text-purple-700 ring-1 ring-inset ring-purple-700/10">
                            Sandbox Test Mode
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-lg font-black text-slate-900 tracking-tight leading-tight truncate">
                      {state.liveName || task.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-stretch md:self-center justify-between w-full md:w-auto">
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest">Live Status:</span>
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all duration-300 ${
                        isLive 
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/10 animate-pulse'
                          : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        {state.liveStatus || "PAUSED"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {campaignId && (
                        <a
                          href={state.campaignUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl transition-all border border-slate-150 flex items-center justify-center"
                          title="Open in Meta Ads Manager"
                        >
                          <ExternalLink size={15} />
                        </a>
                      )}
                      <button 
                        onClick={(e) => { e.stopPropagation(); toggleExpand(task.id); }}
                        className="p-2.5 text-slate-400 hover:text-slate-600 rounded-xl"
                      >
                        {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Audit Grid (Expanded Area) */}
                {isExpanded && (
                  <div className="p-6 md:p-8 bg-slate-50/20 border-t border-slate-100 space-y-8 animate-in slide-in-from-top-4 duration-300">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                      {/* Left: 3 Auditing Sections */}
                      <div className="lg:col-span-7 space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          
                          {/* 1. Campaign Section */}
                          <div className="bg-white p-5 rounded-2xl border border-slate-150 shadow-sm space-y-4">
                            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-2.5">
                              <Layers size={14} className="text-brand-primary" /> Campaign Parameters
                            </h4>
                          <div className="space-y-3.5">
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Objective</span>
                                {state.loadingLiveDetails ? renderSkeleton('w-28', 'h-4') : (
                                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5 animate-in fade-in duration-300">
                                    <span className="w-1.5 h-1.5 rounded-full bg-brand-primary" />
                                    {state.objective || 'Lead Generation'}
                                  </p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Daily/Total Budget</span>
                                {state.loadingLiveDetails ? renderSkeleton('w-20', 'h-5') : (
                                  <p className="text-sm font-black text-slate-900 font-mono animate-in fade-in duration-300">
                                    {state.budget || '$10.00 / Day'}
                                  </p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Budget Strategy</span>
                                {state.loadingLiveDetails ? renderSkeleton('w-44', 'h-4') : (
                                  <p className="text-xs font-medium text-slate-600 flex items-center gap-1 animate-in fade-in duration-300">
                                    <Compass size={12} className="text-slate-400 shrink-0" />
                                    {state.budgetStrategy || 'Advantage+ Campaign Budget (CBO)'}
                                  </p>
                                )}
                              </div>
                              {state.optimizationGoal && (
                                <div className="space-y-1 pt-2 border-t border-slate-50">
                                  <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Optimization Goal</span>
                                  <p className="text-xs font-bold text-indigo-700 animate-in fade-in duration-300">
                                    {state.optimizationGoal.replace(/_/g, ' ')}
                                  </p>
                                </div>
                              )}
                              {state.adFormat && (
                                <div className="space-y-1">
                                  <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Ad Format</span>
                                  <p className="text-xs font-bold text-slate-800 capitalize animate-in fade-in duration-300">
                                    {state.adFormat.replace(/_/g, ' ')}
                                  </p>
                                </div>
                              )}
                            </div>

                          </div>

                          {/* 2. Timeline Section */}
                          <div className="bg-white p-5 rounded-2xl border border-slate-150 shadow-sm space-y-4">
                            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-2.5">
                              <Calendar size={14} className="text-brand-primary" /> Delivery Timeline
                            </h4>
                            <div className="space-y-3.5">
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Start Date</span>
                                {state.loadingLiveDetails ? renderSkeleton('w-24', 'h-4') : (
                                  <p className="text-xs font-bold text-slate-800 animate-in fade-in duration-300">
                                    {state.startDate || 'Tomorrow'}
                                  </p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">End Date</span>
                                {state.loadingLiveDetails ? renderSkeleton('w-32', 'h-4') : (
                                  <p className="text-xs font-bold text-slate-800 animate-in fade-in duration-300">
                                    {state.endDate || 'Continuous delivery'}
                                  </p>
                                )}
                              </div>
                              <div className="pt-2 border-t border-slate-50 text-[10px] text-slate-400 font-medium flex items-center gap-1.5">
                                <Info size={12} className="text-slate-300" />
                                <span>Edits take effect immediately.</span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 3. Ad Set Section */}
                        <div className="bg-white p-5 rounded-2xl border border-slate-150 shadow-sm space-y-4">
                          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2 border-b border-slate-100 pb-2.5">
                            <Target size={14} className="text-brand-primary" /> Ad Set Audience &amp; Targeting
                          </h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-3">
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1">
                                  <MapPin size={10} className="text-slate-400" /> Location
                                </span>
                                {state.loadingLiveDetails ? renderSkeleton('w-28', 'h-4') : (
                                  <p className="text-xs font-bold text-slate-800 animate-in fade-in duration-300">
                                    {state.locations || 'United States'}
                                  </p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1">
                                  <Users size={10} className="text-slate-400" /> Age &amp; Gender
                                </span>
                                {state.loadingLiveDetails ? renderSkeleton('w-32', 'h-4') : (
                                  <p className="text-xs font-bold text-slate-800 animate-in fade-in duration-300">
                                    {state.ageGender || '18 - 65+ • Both Genders'}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="space-y-3">
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Placement Targeting</span>
                                {state.loadingLiveDetails ? renderSkeleton('w-48', 'h-4') : (
                                  <p className="text-xs font-bold text-slate-800 truncate animate-in fade-in duration-300">
                                    {state.placements || 'Advantage+ Placements (Recommended)'}
                                  </p>
                                )}
                              </div>
                              <div className="space-y-1">
                                <span className="text-[9px] font-black uppercase text-slate-400 tracking-wider">Key Targeting Interests</span>
                                {state.loadingLiveDetails ? (
                                  <div className="flex gap-1">
                                    {renderSkeleton('w-16', 'h-5')}
                                    {renderSkeleton('w-20', 'h-5')}
                                    {renderSkeleton('w-14', 'h-5')}
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap gap-1 animate-in fade-in duration-300">
                                    {state.interests && state.interests.map((interest, idx) => (
                                      <span 
                                        key={idx} 
                                        className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-semibold rounded-md border border-indigo-100"
                                      >
                                        {interest}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          {state.formatRationale && (
                            <div className="pt-3 border-t border-slate-50 flex items-start gap-2">
                              <Sparkles size={12} className="text-brand-primary shrink-0 mt-0.5" />
                              <p className="text-[10px] text-slate-500 font-medium italic">{state.formatRationale}</p>
                            </div>
                          )}
                        </div>

                      </div>
                      
                      {/* Right: Ad Creative Mobile Mock Feed Bubble */}
                      <div className="lg:col-span-5 space-y-4">
                        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                          <Smartphone size={14} className="text-brand-primary" /> Ad Creative Mobile Feed Preview
                        </h4>
                        
                        {/* Feed Bubble Layout */}
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-md overflow-hidden max-w-[360px] mx-auto text-slate-800 text-left font-sans">
                          {/* Feed Header */}
                          <div className="p-3 flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-full bg-emerald-800 text-white font-black flex items-center justify-center text-sm shadow-sm shrink-0">
                              {(state.brandName || 'B').charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="text-[13px] font-bold text-slate-900 leading-tight">{state.brandName || state.liveName?.split(' ')[0] || 'Brand'}</span>
                                <span className="w-3.5 h-3.5 rounded-full bg-blue-500 text-white flex items-center justify-center scale-90" title="Verified Brand">
                                  <Check size={8} strokeWidth={4} />
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-400 font-semibold block leading-tight">Sponsored</span>
                            </div>
                          </div>

                          {/* Ad Copy */}
                          <div className="px-3 pb-3 text-xs font-medium text-slate-700 leading-relaxed break-words whitespace-pre-line min-h-[48px]">
                            {state.loadingLiveDetails ? (
                              <div className="space-y-1.5">
                                {renderSkeleton('w-full', 'h-3')}
                                {renderSkeleton('w-11/12', 'h-3')}
                                {renderSkeleton('w-4/5', 'h-3')}
                              </div>
                            ) : (
                              <span className="animate-in fade-in duration-300">{state.adCopy}</span>
                            )}
                          </div>

                          {/* Media Container */}
                          <div className="aspect-[1.91/1] bg-gradient-to-tr from-slate-100 to-slate-200 border-y border-slate-150 flex flex-col items-center justify-center text-center p-4 relative overflow-hidden">
                            {state.loadingLiveDetails ? (
                              <div className="absolute inset-0 bg-slate-200 animate-pulse" />
                            ) : state.imageUrl ? (
                              <img src={state.imageUrl} className="w-full h-full object-cover absolute inset-0 animate-in fade-in duration-300" alt="Ad Creative Preview" />
                            ) : (
                              <div className="space-y-1 z-10 animate-in fade-in duration-300">
                                <Sparkles className="text-brand-primary mx-auto opacity-70" size={28} />
                                <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Image Asset Preview</span>
                                <span className="text-[9px] text-slate-400 font-semibold block">Aspect Ratio: 1.91:1 (Landscape)</span>
                              </div>
                            )}
                          </div>

                          {/* Action Details Block */}
                          <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 min-h-[58px]">
                            <div className="flex-1 min-w-0 space-y-1">
                              {state.loadingLiveDetails ? (
                                <>
                                  {renderSkeleton('w-16', 'h-2.5')}
                                  {renderSkeleton('w-32', 'h-3.5')}
                                </>
                              ) : (
                                <div className="animate-in fade-in duration-300">
                                  <span className="text-[10px] text-slate-400 uppercase font-semibold block tracking-tight truncate">
                                    {state.adLink ? new URL(state.adLink.startsWith('http') ? state.adLink : 'https://' + state.adLink).hostname.replace('www.', '').toUpperCase() : (state.brandName || 'BRAND').toUpperCase()}
                                  </span>
                                  <span className="text-xs font-black text-slate-900 leading-tight block truncate">
                                    {state.adHeadline}
                                  </span>
                                </div>
                              )}
                            </div>
                            {state.loadingLiveDetails ? (
                              renderSkeleton('w-20', 'h-8', 'rounded-md')
                            ) : (
                              <button className="px-3.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-black uppercase tracking-wider rounded-md transition-all shrink-0 animate-in fade-in duration-300">
                                {state.adCta ? state.adCta.replace(/_/g, ' ') : 'Learn More'}
                              </button>
                            )}
                          </div>

                        </div>
                      </div>
                    </div>
                    
                    {/* Bottom Gate Activation Footer */}
                    <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                      <div className="text-xs font-semibold text-slate-400 max-w-md text-center sm:text-left flex items-start gap-2">
                        <Info size={14} className="text-slate-300 shrink-0 mt-0.5" />
                        <span>Campaigns are deployed in a <strong>PAUSED</strong> state. Review all details above carefully. To publish your campaign, toggle it to active.</span>
                      </div>

                      <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                        {/* Pause/Activate Interactive Switch */}
                        <button
                          onClick={() => toggleCampaignStatus(task.id, campaignId || task.id, state.liveStatus, state.isSandbox)}
                          disabled={isLoading}
                          className={`w-full sm:w-auto px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-50 ${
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
                          <span>{isLive ? "Pause Campaign" : "Approve & Activate Campaign"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
