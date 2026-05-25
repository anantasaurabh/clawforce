import React, { useState, useEffect, useRef } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { catalogService, configService, taskService } from '../services/firestore';
import { doc, onSnapshot, collection, query, where, orderBy, limit } from 'firebase/firestore';
import { db } from '../firebase';
import {
  Building2,
  Sparkles,
  Save,
  FileText,
  Download,
  Copy,
  Check,
  Globe,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  Upload,
  X,
  Zap,
  Info,
  Maximize2,
  Minimize2,
  AlertCircle,
  Loader2,
  ArrowRight,
  CheckCircle2,
  Shield,
  Key,
  Box,
  Code,
  Mail,
  BarChart,
  ShieldCheck,
  Image as ImageIcon,
  Link2,
  ExternalLink,
  Edit,
  Users,
  Volume2,
  Palette,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export default function Settings() {
  const { currentUser, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('my-company');
  const [authResult, setAuthResult] = useState(null);
  const [deepLink, setDeepLink] = useState(null);
  const location = useLocation();

  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash;
      if (!hash) return;

      const cleanHash = hash.replace('#', '');

      if (cleanHash === 'my-company') {
        setActiveTab('my-company');
      } else if (cleanHash === 'my-connections' || cleanHash.startsWith('connection@')) {
        setActiveTab('my-connections');
        if (cleanHash.includes('@')) {
          setDeepLink(cleanHash.split('@')[1]);
        }
      } else if (cleanHash === 'auth-providers') {
        setActiveTab('auth-providers');
      }
    };

    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('auth_status');
    if (status) {
      setAuthResult({
        status,
        message: params.get('message'),
        provider: params.get('provider')
      });
      // Clear params from URL
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
    }
  }, []);

  return (
    <div className="space-y-6 mx-auto">
      <div>
        <h1 className="text-4xl font-black text-slate-900">System Settings</h1>
        <p className="text-slate-500 mt-1 font-medium">Manage your account connections and system configurations.</p>
      </div>

      {authResult && (
        <div className={cn(
          "p-4 rounded-2xl flex items-center gap-3 border animate-in fade-in slide-in-from-top-2 duration-500",
          authResult.status === 'success'
            ? "bg-emerald-50 border-emerald-100 text-emerald-800"
            : "bg-red-50 border-red-100 text-red-800"
        )}>
          {authResult.status === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
          <div className="flex-1">
            <p className="font-bold text-sm">
              {authResult.status === 'success'
                ? `Successfully authorized ${authResult.provider || 'the account'}!`
                : `Authorization Failed: ${authResult.message || 'Unknown error'}`
              }
            </p>
          </div>
          <button onClick={() => setAuthResult(null)} className="p-1 hover:bg-black/5 rounded-lg transition-colors">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center border-b border-slate-100 overflow-x-auto no-scrollbar mb-4">
        <button
          onClick={() => setActiveTab('my-company')}
          className={cn(
            "px-1 mx-4 py-3 text-sm font-bold transition-all whitespace-nowrap border-b-4",
            activeTab === 'my-company'
              ? "text-slate-900 border-brand-primary"
              : "text-slate-400 border-transparent hover:text-slate-600"
          )}
        >
          My Identity
        </button>
        <button
          onClick={() => setActiveTab('my-connections')}
          className={cn(
            "px-1 mx-4 py-3 text-sm font-bold transition-all whitespace-nowrap border-b-4",
            activeTab === 'my-connections'
              ? "text-slate-900 border-brand-primary"
              : "text-slate-400 border-transparent hover:text-slate-700"
          )}
        >
          My Connections
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveTab('auth-providers')}
            className={cn(
              "px-1 mx-4 py-3 text-sm font-bold transition-all whitespace-nowrap border-b-4",
              activeTab === 'auth-providers'
                ? "text-slate-900 border-brand-primary"
                : "text-slate-400 border-transparent hover:text-slate-700"
            )}
          >
            Auth Providers (Admin)
          </button>
        )}
      </div>

      {activeTab === 'my-company' && <MyCompany currentUser={currentUser} />}
      {activeTab === 'my-connections' && <MyConnections currentUser={currentUser} deepLink={deepLink} onDeepLinkHandled={() => setDeepLink(null)} />}
      {activeTab === 'auth-providers' && isAdmin && <AuthProvidersAdmin />}
    </div>
  );
}

// --- My Company Component ---

function MyCompany({ currentUser }) {
  const [companyData, setCompanyData] = useState({
    companyInfo: '',
    icp: '',
    brandInfo: '',
    imageGuidelines: '',
    logoUrl: '',
    companyId: '',
    globalReviewToken: '',
    targetFacebookPage: '',
    targetInstagramPage: '',
    targetLinkedInPage: ''
  });
  const [userAuths, setUserAuths] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [buildingField, setBuildingField] = useState(null); // 'icp', 'brandInfo', or 'imageGuidelines'
  const [taskFeedback, setTaskFeedback] = useState(null); // { status: 'success' | 'error' | 'generating', message: string }
  const [activeLocalTab, setActiveLocalTab] = useState('identity');
  const [copySuccess, setCopySuccess] = useState(false);
  const [currentExampleIndex, setCurrentExampleIndex] = useState(0);

  // Parse authorized accounts for live green-tick matching
  const getAuthorizedFacebookPages = () => {
    const creds = userAuths['facebook']?.credentials || {};
    if (!creds.FACEBOOK_PAGE_LIST) return [];
    try {
      return JSON.parse(creds.FACEBOOK_PAGE_LIST);
    } catch (e) {
      return [];
    }
  };

  const getAuthorizedInstagramPages = () => {
    const creds = userAuths['instagram']?.credentials || {};
    if (!creds.INSTAGRAM_PAGE_LIST) return [];
    try {
      return JSON.parse(creds.INSTAGRAM_PAGE_LIST);
    } catch (e) {
      return [];
    }
  };

  const getAuthorizedLinkedInPages = () => {
    const creds = userAuths['linkedin_social']?.credentials || {};
    let pages = [];
    if (creds.LINKEDIN_PAGE_URN) {
      try {
        pages = JSON.parse(creds.LINKEDIN_PAGE_URN);
      } catch (e) {}
    }
    if (creds.LINKEDIN_PERSONAL_INFO) {
      try {
        const personal = JSON.parse(creds.LINKEDIN_PERSONAL_INFO);
        pages = [...pages, ...personal];
      } catch (e) {}
    }
    return pages;
  };

  const renderChannelInput = (label, stateKey, placeholder, providerKey, desc) => {
    const value = companyData[stateKey] || '';
    const selectedParts = value.split(',').map(p => p.trim()).filter(Boolean);
    const hasInput = selectedParts.length > 0;

    // Get authorized list based on providerKey
    let authorizedList = [];
    if (providerKey === 'facebook') {
      authorizedList = getAuthorizedFacebookPages();
    } else if (providerKey === 'instagram') {
      authorizedList = getAuthorizedInstagramPages();
    } else if (providerKey === 'linkedin_social') {
      authorizedList = getAuthorizedLinkedInPages();
    }

    // Match selected parts to authorized items
    const matchedAccounts = [];
    const unmatchedParts = [];

    selectedParts.forEach(part => {
      const found = authorizedList.find(item => {
        const itemId = item.id || item.urn;
        return (
          itemId === part ||
          item.name?.toLowerCase().includes(part.toLowerCase()) ||
          item.username?.toLowerCase().includes(part.toLowerCase())
        );
      });

      if (found) {
        const foundId = found.id || found.urn;
        if (!matchedAccounts.some(m => (m.id || m.urn) === foundId)) {
          matchedAccounts.push(found);
        }
      } else {
        unmatchedParts.push(part);
      }
    });

    const isAllVerified = hasInput && unmatchedParts.length === 0;

    return (
      <div className="space-y-4">
        {/* Label & Description & Global Verification Badge */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-black text-slate-900">{label}</h4>
            <p className="text-[11px] text-slate-400 font-medium">{desc}</p>
          </div>
          {hasInput && (
            <div className="flex items-center">
              {isAllVerified ? (
                <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm animate-in fade-in zoom-in-95 duration-200">
                  <CheckCircle2 size={12} className="text-emerald-500" />
                  Verified Connection
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-1 bg-rose-50 text-rose-700 border border-rose-100 rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm animate-in fade-in zoom-in-95 duration-200">
                  <AlertCircle size={12} className="text-rose-500" />
                  {matchedAccounts.length > 0 ? "Partially Verified" : "Unverified Asset"}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 1. Connected Pages Selection Area */}
        {authorizedList.length > 0 ? (
          <div className="space-y-2">
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              Available Connected Accounts (Click to Toggle)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {authorizedList.map(item => {
                const itemId = item.id || item.urn;
                const isSelected = selectedParts.includes(itemId) || selectedParts.some(p => p.toLowerCase() === item.name?.toLowerCase() || (item.username && p.toLowerCase() === item.username.toLowerCase()));
                
                return (
                  <button
                    key={itemId}
                    type="button"
                    onClick={() => {
                      let newParts;
                      if (isSelected) {
                        // Remove by ID, Name or Username
                        newParts = selectedParts.filter(p => 
                          p !== itemId && 
                          p.toLowerCase() !== item.name?.toLowerCase() &&
                          (!item.username || p.toLowerCase() !== item.username.toLowerCase())
                        );
                      } else {
                        // Add by ID/URN
                        newParts = [...selectedParts, itemId];
                      }
                      setCompanyData({
                        ...companyData,
                        [stateKey]: newParts.join(', ')
                      });
                    }}
                    className={cn(
                      "flex items-center justify-between p-3.5 rounded-2xl border transition-all text-left group",
                      isSelected
                        ? "bg-emerald-50/40 border-emerald-200 hover:border-emerald-300 shadow-sm"
                        : "bg-white border-slate-100 hover:border-slate-200 hover:bg-slate-50"
                    )}
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className={cn(
                        "w-9 h-9 rounded-xl flex items-center justify-center font-bold border shrink-0 text-xs overflow-hidden",
                        isSelected 
                          ? "bg-emerald-100 text-emerald-700 border-emerald-200" 
                          : "bg-slate-50 text-slate-400 border-slate-100"
                      )}>
                        {item.pic ? (
                          <img src={item.pic} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          item.name?.charAt(0) || 'P'
                        )}
                      </div>
                      <div className="overflow-hidden">
                        <p className="text-xs font-black text-slate-800 truncate">{item.name}</p>
                        <p className="text-[9px] text-slate-400 font-medium font-mono truncate">
                          {item.username ? `@${item.username} • ` : ''}ID: {itemId}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 ml-2">
                      {isSelected ? (
                        <span className="flex items-center gap-1 text-[9px] font-black text-emerald-600 uppercase tracking-widest bg-emerald-100/50 px-2 py-0.5 rounded border border-emerald-200">
                          <Check size={8} strokeWidth={3} /> Selected
                        </span>
                      ) : (
                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50 px-2 py-0.5 rounded border border-slate-100 group-hover:bg-slate-100 transition-colors">
                          Select
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="bg-slate-50/50 border border-dashed border-slate-200 rounded-2xl p-6 text-center">
            <p className="text-xs font-bold text-slate-400">No connected {label.replace('Business ', '').replace(' target ', '')}s found.</p>
            <button
              type="button"
              onClick={() => {
                window.location.hash = `#connection@${providerKey}`;
                setActiveTab('my-connections');
              }}
              className="mt-2 text-[10px] font-black text-brand-primary uppercase tracking-widest hover:underline inline-flex items-center gap-1"
            >
              Configure Connections <ArrowRight size={12} />
            </button>
          </div>
        )}

        {/* 2. Text Input for Manual Entry / Viewing Selected IDs */}
        <div className="space-y-1.5">
          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
            Selected Channels ID/Name (Comma Separated)
          </label>
          <div className="relative flex items-center">
            <input
              type="text"
              value={value}
              onChange={(e) => setCompanyData({ ...companyData, [stateKey]: e.target.value })}
              placeholder={placeholder}
              className={cn(
                "w-full px-5 py-3.5 bg-slate-50 border rounded-2xl text-sm font-bold text-slate-800 placeholder:text-slate-300 transition-all focus:outline-none focus:ring-2 focus:ring-slate-900/5 focus:bg-white",
                hasInput && (isAllVerified ? "border-emerald-200 focus:border-emerald-500" : "border-rose-200 focus:border-rose-500"),
                !hasInput && "border-slate-100 focus:border-slate-300"
              )}
            />
          </div>
        </div>

        {/* 3. Feedback / Status of entered pages */}
        {hasInput && (
          <div className="space-y-2 animate-in slide-in-from-top-1 duration-200">
            {/* Show details for unmatched parts if any */}
            {unmatchedParts.map((part, index) => (
              <div key={index} className="bg-rose-50/30 border border-rose-100/50 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start md:items-center gap-3">
                  <div className="w-10 h-10 shrink-0 rounded-xl bg-rose-100/50 flex items-center justify-center text-rose-600 font-bold border border-rose-100">
                    ?
                  </div>
                  <div>
                    <p className="text-xs font-black text-slate-800">Connection details not found for "{part}"</p>
                    <p className="text-[10px] text-slate-500 font-medium max-w-lg mt-0.5 leading-relaxed">
                      We couldn't find an authorized {label.replace('Business ', '').replace(' target ', '')} matching "{part}" in your active integrations. Please make sure the name or ID is correct.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    window.location.hash = `#connection@${providerKey}`;
                    setActiveTab('my-connections');
                  }}
                  className="shrink-0 flex items-center gap-1 text-[10px] font-black text-rose-600 uppercase tracking-wider hover:underline"
                >
                  Configure Connections <ArrowRight size={12} />
                </button>
              </div>
            ))}
            
            {/* Show confirmation of matched parts if any */}
            {matchedAccounts.map((account, index) => {
              const accountId = account.id || account.urn;
              return (
                <div key={index} className="bg-emerald-50/30 border border-emerald-100/50 rounded-2xl p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100/50 flex items-center justify-center text-emerald-600 font-bold border border-emerald-100 overflow-hidden">
                      {account.pic ? (
                        <img src={account.pic} alt={account.name} className="w-full h-full object-cover" />
                      ) : (
                        account.name?.charAt(0) || 'P'
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-800">{account.name}</p>
                      <p className="text-[10px] text-slate-400 font-medium font-mono">
                        ID/URN: {accountId} {account.username ? `(@${account.username})` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-[10px] font-black text-emerald-600 uppercase tracking-widest bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-100">
                    Ready to Publish
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const allExamples = {
    identity: [
      {
        title: 'SaaS / Tech Startup',
        image: '/examples/core_identity_example_tech_1777920041908.png',
        description: 'We provide AI-driven marketing automation for e-commerce brands, helping them scale without increasing headcount. Our mission is to democratize elite-level marketing strategy.'
      },
      {
        title: 'Local Service Business',
        image: '/examples/identity_local_service_1777920767853.png',
        description: 'A family-owned plumbing and HVAC company serving the tri-state area. We pride ourselves on 24/7 availability, transparent pricing, and 5-star community trust.'
      },
      {
        title: 'E-commerce Brand',
        image: '/examples/minimalist_clean_style_1777917912657.png',
        description: 'A sustainable lifestyle brand focusing on organic home goods and eco-friendly kitchenware. We cater to modern families who value quality and environmental responsibility.'
      },
      {
        title: 'Content Creator / Portfolio',
        image: '/examples/identity_creator_portfolio_1777920804390.png',
        description: 'A digital creator focusing on high-end lifestyle, tech reviews, and minimal productivity. Built for an audience that values aesthetic excellence and focused living.'
      }
    ],
    icp: [
      {
        title: 'B2B Decision Makers',
        image: '/examples/target_audience_example_b2b_1777920076463.png',
        description: 'Marketing Directors at mid-sized e-commerce companies ($1M-$10M ARR) who are struggling with manual campaign management and high customer acquisition costs.'
      },
      {
        title: 'Health-Conscious Shoppers',
        image: '/examples/icp_d2c_health_shopper_1777920844584.png',
        description: 'Millennial professionals living in urban areas who prioritize organic ingredients, sustainable packaging, and transparent brand ethics in their daily purchases.'
      },
      {
        title: 'Enterprise Tech Leaders',
        image: '/examples/icp_enterprise_tech_leader_1777920887407.png',
        description: 'CTOs and VPs of Engineering at Fortune 500 companies looking for enterprise-grade AI solutions that comply with strict security and data privacy regulations.'
      },
      {
        title: 'Local Homeowners',
        image: '/examples/identity_local_service_1777920767853.png',
        description: 'Middle-aged homeowners in suburban neighborhoods who value reliability and long-term maintenance partnerships for their high-value residential properties.'
      }
    ],
    brand: [
      {
        title: 'Friendly & Witty',
        image: '/examples/brand_voice_example_friendly_1777920112286.png',
        description: 'Our voice is like a smart, funny friend. We use clear language, relatable analogies, and a touch of humor to make complex topics feel approachable and fun.'
      },
      {
        title: 'Authoritative & Bold',
        image: '/examples/moody_cinematic_style_1777917964987.png',
        description: 'We are the industry experts. Our voice is confident, direct, and uncompromising on quality. We lead with data-driven insights and bold results that speak for themselves.'
      },
      {
        title: 'Inspirational & Visionary',
        image: '/examples/brand_voice_inspirational_1777920933960.png',
        description: 'We believe in the power of potential. Our voice is empathetic, powerful, and always looking toward the horizon. We inspire our community to build the future they imagine.'
      },
      {
        title: 'Educational & Simple',
        image: '/examples/brand_voice_educational_1777920981161.png',
        description: 'Complexity is the enemy. Our voice is the ultimate simplifier—clear, helpful, and intellectually accessible. We break down the hardest problems into simple, actionable steps.'
      }
    ],
    visuals: [
      {
        title: 'Minimalist & Clean',
        image: '/examples/minimalist_clean_style_1777917912657.png',
        description: 'Soft pastels, high white space, san-serif typography. Best for modern, professional, and breathable designs.'
      },
      {
        title: 'Vibrant & Energetic',
        image: '/examples/vibrant_energetic_style_1777917935686.png',
        description: 'High contrast, bold neon colors, dynamic angles. Best for youthful, striking, and high-energy brands.'
      },
      {
        title: 'Moody & Cinematic',
        image: '/examples/moody_cinematic_style_1777917964987.png',
        description: 'Deep shadows, warm amber highlights, film grain. Best for high-end lifestyle and storytelling-driven content.'
      },
      {
        title: 'Premium & Elegant',
        image: '/examples/premium_elegant_style_1777917993635.png',
        description: 'Gold accents, deep matte black backgrounds, luxurious textures. Best for sophisticated and exclusive products.'
      }
    ]
  };

  const activeExamples = allExamples[activeLocalTab] || [];

  // Use a ref for real-time listeners to avoid stale closures
  const buildingFieldRef = React.useRef(null);

  const tabs = [
    { id: 'identity', label: 'Core Identity', icon: Building2, hint: 'Tell Clawforce about your business, products, and overall mission. This is the foundation for everything else.' },
    { id: 'icp', label: 'Target Audience', icon: Users, canGenerate: true, hint: 'A detailed breakdown of who you are selling to. Use the "Let Clawforce Generate" button to build this from your identity.' },
    { id: 'brand', label: 'Brand Voice', icon: Volume2, canGenerate: true, hint: 'Define your tone, personality, and communication style. This ensures all generated content sounds like you.' },
    { id: 'visuals', label: 'Visual Style', icon: Palette, canGenerate: true, hint: 'Guidelines for images, colors, and creative direction. Includes examples of what to aim for.' },
    { id: 'channels', label: 'Target Channels', icon: Link2, hint: 'Specify your target Facebook, Instagram, and LinkedIn pages for campaign execution. Inputs will be verified with authorized accounts.' },
  ];

  const activeTab = tabs.find(t => t.id === activeLocalTab);

  useEffect(() => {
    // Initial fetch
    Promise.all([
      configService.getCompanyInfo(currentUser.uid),
      catalogService.getUserAuthorizations(currentUser.uid)
    ]).then(([configData, authsData]) => {
      setCompanyData(prev => ({ ...prev, ...configData }));
      setUserAuths(authsData || {});
      setLoading(false);
    }).catch(err => {
      console.error(err);
      setLoading(false);
    });

    // Real-time listener for config updates
    const unsubConfig = onSnapshot(doc(db, `artifacts/clwhq-001/userConfigs`, currentUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setCompanyData(prev => ({
          ...prev,
          companyInfo: data.companyInfo || prev.companyInfo,
          icp: data.icp || prev.icp,
          brandInfo: data.brandInfo || prev.brandInfo,
          imageGuidelines: data.imageGuidelines || prev.imageGuidelines,
          logoUrl: data.logoUrl || prev.logoUrl || '',
          companyId: data.companyId || prev.companyId || currentUser.uid,
          globalReviewToken: data.globalReviewToken || prev.globalReviewToken,
          targetFacebookPage: data.targetFacebookPage || prev.targetFacebookPage || '',
          targetInstagramPage: data.targetInstagramPage || prev.targetInstagramPage || '',
          targetLinkedInPage: data.targetLinkedInPage || prev.targetLinkedInPage || ''
        }));

        // If the field we are building has content now, stop the loading state
        const fieldMap = { 'icp': 'icp', 'brand': 'brandInfo', 'visuals': 'imageGuidelines' };
        const currentTargetField = fieldMap[buildingFieldRef.current];
        if (currentTargetField && data[currentTargetField]) {
          buildingFieldRef.current = null;
          setBuildingField(null);
        }
      }
    });

    // Real-time listener for task status
    const tasksRef = collection(db, `artifacts/clwhq-001/public/data/silent_tasks`);
    // WORKAROUND: Remove orderBy to avoid composite index requirement (failed-precondition)
    const q = query(tasksRef, where('ownerId', '==', currentUser.uid));
    const unsubTasks = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty && buildingFieldRef.current) {
        // Sort client-side to find the latest task
        const sortedDocs = [...snapshot.docs].sort((a, b) => {
          const timeA = a.data().startTime?.toMillis() || 0;
          const timeB = b.data().startTime?.toMillis() || 0;
          return timeB - timeA;
        });

        const taskData = sortedDocs[0].data();
        if (taskData.status === 'failed') {
          console.error(`Task failed for ${buildingFieldRef.current}:`, taskData.error);
          setTaskFeedback({ 
            status: 'error', 
            message: 'Earlier attempt failed, please retry.' 
          });
          buildingFieldRef.current = null;
          setBuildingField(null);
        } else if (taskData.status === 'completed') {
          setTaskFeedback({ status: 'success', message: 'Strategy generated and saved!' });
          // Content should arrive via config listener. Timeout if it doesn't.
          setTimeout(() => {
            if (buildingFieldRef.current) {
              buildingFieldRef.current = null;
              setBuildingField(null);
            }
            setTaskFeedback(null);
          }, 3000);
        } else if (taskData.status === 'running' || taskData.status === 'enqueued') {
          setTaskFeedback({ 
            status: 'generating', 
            message: 'Our AI Agent Marketing Strategist is working on it and content will be updated automatically. Check back later Estimated Time: ~3mins' 
          });
        }
      }
    }, (error) => {
      console.error('[Firestore] Task snapshot error:', error);
    });

    return () => {
      unsubConfig();
      unsubTasks();
    };
  }, [currentUser.uid]);

  // Reset example index when switching tabs
  useEffect(() => {
    setCurrentExampleIndex(0);
  }, [activeLocalTab]);

  const handleSaveField = async (field, value) => {
    setSaving(true);
    try {
      if (field === 'channels') {
        await configService.updateCompanyInfo(currentUser.uid, {
          targetFacebookPage: companyData.targetFacebookPage || '',
          targetInstagramPage: companyData.targetInstagramPage || '',
          targetLinkedInPage: companyData.targetLinkedInPage || ''
        });
      } else if (field === 'visuals') {
        await configService.updateCompanyInfo(currentUser.uid, {
          imageGuidelines: value,
          logoUrl: companyData.logoUrl || ''
        });
      } else {
        const fieldMap = { 'identity': 'companyInfo', 'icp': 'icp', 'brand': 'brandInfo' };
        const dbField = fieldMap[field];
        await configService.updateCompanyInfo(currentUser.uid, { [dbField]: value });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleGenerate = async (field) => {
    if (!companyData.companyInfo.trim()) {
      alert("Please provide Company Identity first so Clawforce has context to generate this.");
      setActiveLocalTab('identity');
      return;
    }

    setSaving(true);
    try {
      // 0. Ensure Review Token exists
      const token = await configService.initializeGlobalReviewToken(currentUser.uid);

      let agentId = 'marketing-strategist';
      let title, prompt;
      
      if (field === 'icp') {
        title = 'Marketing Strategist: Building Target Audience';
        prompt = `Build a detailed Ideal Customer Profile (ICP) based on the following company information:\n\n${companyData.companyInfo}\n\nOutput the final ICP in markdown format. Use the skill 'post-marketing-strategy' with field='icp'.`;
      } else if (field === 'brand') {
        title = 'Marketing Strategist: Crafting Brand Voice';
        prompt = `Craft detailed Brand Guidelines (Voice, Tone, Personality) based on the following company information:\n\n${companyData.companyInfo}\n\nOutput the final guidelines in markdown format. Use the skill 'post-marketing-strategy' with field='brandInfo'.`;
      } else if (field === 'visuals') {
        title = 'Marketing Strategist: Defining Visual Style';
        prompt = `Define detailed Visual Style Guidelines (Image style, color palette, creative direction) based on the following company information:\n\n${companyData.companyInfo}\n\nInclude examples or descriptions of ideal visuals. Output in markdown format. Use the skill 'post-marketing-strategy' with field='imageGuidelines'.`;
      }

      buildingFieldRef.current = field;
      setBuildingField(field);
      setTaskFeedback({ 
        status: 'generating', 
        message: 'Our AI Agent Marketing Strategist is working on it and content will be updated automatically. Check back later Estimated Time: ~3mins' 
      });

      await taskService.createSilentOperation(
        currentUser.uid,
        agentId,
        title,
        prompt,
        {
          companyInfo: companyData.companyInfo,
          targetField: field // passed for metadata
        }
      );
    } catch (err) {
      console.error(err);
      buildingFieldRef.current = null;
      setBuildingField(null);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = () => {
    const fieldMap = { 'identity': 'companyInfo', 'icp': 'icp', 'brand': 'brandInfo', 'visuals': 'imageGuidelines' };
    const content = companyData[fieldMap[activeLocalTab]];
    navigator.clipboard.writeText(content);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const activeContent = (() => {
    const fieldMap = { 'identity': 'companyInfo', 'icp': 'icp', 'brand': 'brandInfo', 'visuals': 'imageGuidelines' };
    return companyData[fieldMap[activeLocalTab]] || '';
  })();

  const setContent = (val) => {
    const fieldMap = { 'identity': 'companyInfo', 'icp': 'icp', 'brand': 'brandInfo', 'visuals': 'imageGuidelines' };
    setCompanyData({ ...companyData, [fieldMap[activeLocalTab]]: val });
  };

  if (loading) return <div className="flex items-center justify-center p-12"><Loader2 className="animate-spin text-brand-primary" size={32} /></div>;

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-[700px] animate-in fade-in slide-in-from-bottom-4 duration-700">
      {/* Sidebar - File Browser Style */}
      <div className="w-full lg:w-72 shrink-0 bg-white rounded-[32px] border border-slate-100 shadow-sm flex flex-col overflow-hidden">
        <div className="p-6 border-b border-slate-50 bg-slate-50/30">
          <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
            <Building2 size={14} /> My Identity
          </h3>
        </div>
        <div className="flex-1 p-3 space-y-1 overflow-y-auto">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveLocalTab(tab.id)}
              className={cn(
                "w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl transition-all text-sm font-bold group",
                activeLocalTab === tab.id
                  ? "bg-slate-900 text-white shadow-xl shadow-slate-900/10"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <tab.icon size={18} className={cn(activeLocalTab === tab.id ? "text-brand-primary" : "text-slate-300 group-hover:text-slate-400")} />
              <span className="flex-1 text-left">{tab.label}</span>
              {buildingField === tab.id && <RefreshCw size={14} className="animate-spin text-brand-primary" />}
            </button>
          ))}
        </div>

        {companyData.companyId && (
          <div className="p-6 border-t border-slate-50 bg-slate-50/30">
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Company Token</div>
            <div className="text-[10px] font-mono text-slate-500 bg-white border border-slate-100 rounded-lg p-2 break-all line-clamp-2">
              {companyData.globalReviewToken || 'Token Pending...'}
            </div>
          </div>
        )}
      </div>

      {/* Main Document Pane */}
      <div className="flex-1 bg-white rounded-[32px] border border-slate-100 shadow-xl shadow-slate-200/20 flex flex-col overflow-hidden relative group/pane">
        {/* Pane Header */}
        <div className="px-8 py-5 border-b border-slate-50 flex items-center justify-between bg-white sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center text-slate-900 border border-slate-100">
              <activeTab.icon size={20} className={activeLocalTab === 'identity' ? 'text-slate-900' : 'text-brand-primary'} />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 leading-none">{activeTab.label}</h2>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1">{activeLocalTab === 'identity' ? 'Source Content' : 'AI-Enhanced Asset'}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeTab.canGenerate && (
              <button
                onClick={() => handleGenerate(activeLocalTab)}
                disabled={saving || buildingField}
                className={cn(
                   "flex items-center gap-2 px-4 py-2 rounded-xl transition-all text-[10px] font-black uppercase tracking-widest disabled:opacity-50",
                   buildingField === activeLocalTab 
                    ? "bg-slate-100 text-slate-400" 
                    : "bg-brand-primary/10 text-brand-primary hover:bg-brand-primary/20"
                )}
              >
                {buildingField === activeLocalTab ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}
                {buildingField === activeLocalTab ? 'Architect Working...' : 'Let Clawforce Generate'}
              </button>
            )}

            {activeLocalTab !== 'channels' && (
              <button
                onClick={handleCopy}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-all"
                title="Copy Content"
              >
                {copySuccess ? <Check size={18} className="text-emerald-500" /> : <Copy size={18} />}
              </button>
            )}

            <button
              onClick={() => handleSaveField(activeLocalTab, activeContent)}
              disabled={saving || buildingField === activeLocalTab}
              className="flex items-center gap-2 px-6 py-2 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-all text-[10px] font-black uppercase tracking-widest shadow-lg shadow-slate-900/20 disabled:opacity-50"
            >
              {saving ? <Loader2 className="animate-spin" size={14} /> : <Save size={14} />}
              Save
            </button>

            {taskFeedback && (
              <div className={cn(
                "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 animate-in fade-in slide-in-from-right-4 duration-300 shadow-sm border",
                taskFeedback.status === 'success' ? "bg-emerald-50 text-emerald-600 border-emerald-100" :
                taskFeedback.status === 'error' ? "bg-rose-50 text-rose-600 border-rose-100" :
                "bg-brand-primary/5 text-brand-primary border-brand-primary/10"
              )}>
                {taskFeedback.status === 'generating' && <RefreshCw size={12} className="animate-spin" />}
                {taskFeedback.status === 'success' && <Check size={12} />}
                {taskFeedback.status === 'error' && <X size={12} />}
                {taskFeedback.message}
              </div>
            )}
          </div>
        </div>

        {/* Hints/Info Bar */}
        <div className="px-8 py-3 bg-amber-50/50 border-b border-amber-50/80 flex items-start gap-3">
          <Info size={14} className="text-amber-500 mt-0.5 shrink-0" />
          <p className="text-[11px] text-amber-700 font-medium leading-relaxed">
            {activeTab.hint}
          </p>
        </div>

        {/* Editor Area */}
        <div className="flex-1 flex flex-col relative overflow-hidden">
          {activeLocalTab === 'channels' ? (
            <div className="flex-1 p-8 overflow-y-auto space-y-6 bg-slate-50/50">
              <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm space-y-6">
                
                {/* Facebook Input Area */}
                {renderChannelInput(
                  'Facebook Page',
                  'targetFacebookPage',
                  'Enter Facebook Page ID or Name (e.g. 104829384729 or "My Brand Page")',
                  'facebook',
                  'Verify target Facebook page where posts should be published.'
                )}

                <div className="h-px bg-slate-100" />

                {/* Instagram Input Area */}
                {renderChannelInput(
                  'Instagram Business Account',
                  'targetInstagramPage',
                  'Enter Instagram Account ID, Name or Username (e.g. "mybrand")',
                  'instagram',
                  'Verify connected Instagram business account.'
                )}

                <div className="h-px bg-slate-100" />

                {/* LinkedIn Input Area */}
                {renderChannelInput(
                  'LinkedIn Page or Profile',
                  'targetLinkedInPage',
                  'Enter LinkedIn Page Name, Personal Name, or Organization URN (e.g. urn:li:organization:12345)',
                  'linkedin_social',
                  'Verify LinkedIn organization page or personal profile.'
                )}

              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-y-auto">
              {activeLocalTab === 'visuals' && (
                <div className="px-8 pt-6 pb-2 border-b border-slate-50 space-y-4">
                  <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 flex flex-col md:flex-row items-center gap-4">
                    <div className="flex-1 w-full space-y-1">
                      <label className="text-xs font-black text-slate-900 uppercase tracking-widest flex items-center gap-1.5">
                        <Palette size={12} className="text-brand-primary" />
                        Brand Logo URL
                      </label>
                      <input
                        type="text"
                        value={companyData.logoUrl || ''}
                        onChange={(e) => setCompanyData({ ...companyData, logoUrl: e.target.value })}
                        placeholder="Enter transparent PNG or JPEG logo URL (e.g. https://domain.com/logo.png)"
                        className="w-full px-4 py-2.5 bg-white border border-slate-100 rounded-xl text-sm font-bold text-slate-800 placeholder:text-slate-300 focus:outline-none focus:border-slate-300"
                      />
                    </div>
                    {companyData.logoUrl && (
                      <div className="shrink-0 w-16 h-16 rounded-xl border border-slate-100 bg-white flex items-center justify-center p-2 shadow-inner overflow-hidden">
                        <img
                          src={companyData.logoUrl}
                          alt="Brand Logo"
                          className="max-w-full max-h-full object-contain"
                          onError={(e) => { e.target.style.display = 'none'; }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
              <textarea
                value={activeContent}
                onChange={(e) => setContent(e.target.value)}
                placeholder={buildingField === activeLocalTab ? `Clawforce is crafting your ${activeTab.label.toLowerCase()}...` : `Enter your ${activeTab.label.toLowerCase()} here...`}
                disabled={buildingField === activeLocalTab}
                className={cn(
                  "flex-1 w-full p-8 bg-transparent focus:outline-none resize-none text-slate-700 font-bold text-lg leading-relaxed placeholder:text-slate-300 transition-all min-h-[300px]",
                  buildingField === activeLocalTab && "animate-pulse"
                )}
              />
            </div>
          )}

          {/* Dynamic Examples Carousel */}
          {activeExamples.length > 0 && !buildingField && (
            <div className="px-8 pb-8 pt-4 border-t border-slate-50 bg-slate-50/50">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <ImageIcon size={14} className="text-brand-primary" />
                  <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest">
                    {activeLocalTab === 'visuals' ? 'Visual Style Examples' : 'Inspiration & Templates'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col md:flex-row gap-6 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm animate-in fade-in slide-in-from-right-4 duration-500" key={`${activeLocalTab}-${currentExampleIndex}`}>
                {activeExamples[currentExampleIndex] && (
                  <>
                    <div className="w-full md:w-32 h-32 shrink-0 rounded-xl overflow-hidden border border-slate-100 shadow-inner bg-slate-50">
                      <img
                        src={activeExamples[currentExampleIndex].image}
                        alt={activeExamples[currentExampleIndex].title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 py-1 flex flex-col">
                      <h4 className="text-sm font-black text-slate-900 mb-2">{activeExamples[currentExampleIndex].title}</h4>
                      <p className="text-xs font-medium text-slate-500 leading-relaxed italic mb-4">
                        "{activeExamples[currentExampleIndex].description}"
                      </p>
                      
                      <div className="mt-auto flex items-center justify-between border-t border-slate-50 pt-4">
                        <button
                          onClick={() => {
                            const currentText = activeContent ? activeContent + '\n\n' : '';
                            const prefix = activeLocalTab === 'visuals' ? '## Visual Direction: ' : '## Template: ';
                            setContent(currentText + prefix + `${activeExamples[currentExampleIndex].title}\n${activeExamples[currentExampleIndex].description}`);
                          }}
                          className="px-4 py-2 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-slate-800 transition-all flex items-center gap-2"
                        >
                          <Plus size={12} /> Use This Template
                        </button>

                        {activeExamples.length > 1 && (
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => setCurrentExampleIndex(prev => (prev === 0 ? activeExamples.length - 1 : prev - 1))}
                              className="p-1.5 bg-slate-50 border border-slate-100 rounded-lg hover:border-slate-200 transition-all text-slate-600"
                            >
                              <ChevronLeft size={14} />
                            </button>
                            <span className="text-[10px] font-black text-slate-400 font-mono tracking-tighter">
                              {currentExampleIndex + 1} / {activeExamples.length}
                            </span>
                            <button
                              onClick={() => setCurrentExampleIndex(prev => (prev === activeExamples.length - 1 ? 0 : prev + 1))}
                              className="p-1.5 bg-slate-50 border border-slate-100 rounded-lg hover:border-slate-200 transition-all text-slate-600"
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Visual Feedback for Generation */}
          {buildingField === activeLocalTab && (
            <div className="absolute inset-0 bg-white/40 backdrop-blur-[2px] flex flex-col items-center justify-center gap-4 animate-in fade-in duration-500">
              <div className="w-16 h-16 rounded-full bg-brand-primary/10 flex items-center justify-center border border-brand-primary/20">
                <RefreshCw size={32} className="animate-spin text-brand-primary" />
              </div>
              <div className="text-center">
                <p className="text-sm font-black text-slate-900">Crafting Strategy...</p>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">This usually takes 15-30 seconds</p>
              </div>
            </div>
          )}

          {!activeContent && !buildingField && activeLocalTab !== 'visuals' && activeLocalTab !== 'channels' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 opacity-20 pointer-events-none">
              <activeTab.icon size={64} className="text-slate-200" />
              <p className="text-sm font-bold text-slate-300">Document is Empty</p>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-8 py-4 border-t border-slate-50 flex items-center justify-between bg-slate-50/30 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck size={14} className="text-emerald-500" />
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Context Synchronized with Agentic Runners</span>
          </div>

          <div className="flex items-center gap-4">
            <a
              href={`${import.meta.env.VITE_BACKEND_URL}/${activeLocalTab === 'identity' ? 'identity' : activeLocalTab}/${companyData.companyId}${companyData.globalReviewToken ? '?token=' + companyData.globalReviewToken : ''}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-black text-brand-primary uppercase tracking-widest flex items-center gap-1.5 hover:underline"
            >
              View Live API <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- My Connections Component (User Facing) ---
function MyConnections({ currentUser, deepLink, onDeepLinkHandled }) {
  const [groups, setGroups] = useState([]);
  const [apps, setApps] = useState([]);
  const [userAuths, setUserAuths] = useState({});
  const [loading, setLoading] = useState(true);
  const [activeGroupId, setActiveGroupId] = useState(null);

  useEffect(() => {
    fetchData();
  }, [currentUser]);

  async function fetchData() {
    try {
      setLoading(true);
      const [fetchedGroups, fetchedApps, fetchedAuths] = await Promise.all([
        catalogService.getAuthGroups(),
        catalogService.getAuthApps(),
        catalogService.getUserAuthorizations(currentUser.uid)
      ]);
      setGroups(fetchedGroups);
      setApps(fetchedApps);
      setUserAuths(fetchedAuths || {});
      if (fetchedGroups.length > 0) {
        setActiveGroupId(fetchedGroups[0].id);
      }
      setLoading(false);
    } catch (err) {
      console.error(err);
      setLoading(false);
    }
  }

  useEffect(() => {
    if (deepLink && apps.length > 0) {
      const app = apps.find(a => a.id === deepLink);
      if (app) {
        setActiveGroupId(app.groupId);
        // Delay scroll to allow render of the group content
        setTimeout(() => {
          const el = document.getElementById(`app-${deepLink}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('ring-2', 'ring-brand-primary', 'ring-offset-8', 'shadow-2xl');
            setTimeout(() => el.classList.remove('ring-2', 'ring-brand-primary', 'ring-offset-8', 'shadow-2xl'), 3000);
          }
          onDeepLinkHandled();
        }, 300);
      }
    }
  }, [deepLink, apps]);

  const handleAuthorize = async (appId) => {
    try {
      // Redirect user to the backend which will construct the Auth URL.
      const currentUrl = window.location.origin + window.location.pathname + '#connection@' + appId;
      const stateObj = {
        userId: currentUser.uid,
        agentId: 'settings',
        redirectUrl: currentUrl
      };
      const stateStr = btoa(JSON.stringify(stateObj));
      window.location.href = `${import.meta.env.VITE_BACKEND_URL}/auth/${appId}?state=${stateStr}`;
    } catch (err) {
      console.error(err);
      alert('Failed to initiate authorization');
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center p-12"><Loader2 className="animate-spin text-brand-primary" size={32} /></div>;
  }

  if (groups.length === 0) {
    return (
      <div className="bg-white p-8 rounded-3xl border border-slate-100 text-center">
        <p className="text-slate-500 font-medium">No connection groups have been configured yet.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row gap-8">
      {/* Group Sidebar */}
      <div className="w-full md:w-64 shrink-0 space-y-2">
        {groups.map(group => (
          <button
            key={group.id}
            onClick={() => setActiveGroupId(group.id)}
            className={cn(
              "w-full text-left px-4 py-3 rounded-xl font-bold transition-all text-sm flex items-center justify-between",
              activeGroupId === group.id
                ? "bg-white border border-slate-100 shadow-sm text-brand-primary"
                : "text-slate-500 hover:bg-white/50"
            )}
          >
            <span>{group.name}</span>
          </button>
        ))}
      </div>

      {/* Apps Content */}
      <div className="flex-1 space-y-4">
        {apps.filter(a => a.groupId === activeGroupId).length === 0 ? (
          <div className="bg-white p-8 rounded-3xl border border-slate-100 text-center text-slate-500 text-sm">
            No applications available in this group.
          </div>
        ) : (
          apps.filter(a => a.groupId === activeGroupId).map(app => {
            const isConnected = !!userAuths[app.id];
            const authData = userAuths[app.id];
            const credentials = authData?.credentials || {};
            // Standardized key or fallback to legacy per-app keys
            const expiresAt = credentials.token_expires_at || credentials[`${app.id}_expires_at`];
            const isExpired = expiresAt && Date.now() > expiresAt;
            const isNearExpiry = expiresAt && (expiresAt - Date.now() < 3 * 24 * 60 * 60 * 1000);

            const getExpiryInfo = () => {
              if (!expiresAt) return null;
              const diff = expiresAt - Date.now();
              if (diff < 0) return 'Expired';
              const days = Math.floor(diff / (1000 * 60 * 60 * 24));
              if (days > 0) return `Expires in ${days} days`;
              const hours = Math.floor(diff / (1000 * 60 * 60));
              return `Expires in ${hours} hours`;
            };

            const formatFullExpiry = (ts) => {
              if (!ts || isNaN(ts)) return null;
              const date = new Date(ts);
              if (date.toString() === 'Invalid Date') return null;
              return date.toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true
              });
            };

            const expiryInfo = getExpiryInfo();

            return (
              <div key={app.id} id={`app-${app.id}`} className="bg-white p-6 rounded-3xl border border-slate-100 flex flex-col gap-6 scroll-mt-24 transition-all duration-500">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <h3 className="text-lg font-black text-slate-900">{app.name}</h3>
                    <p className="text-sm text-slate-500 mt-1 font-medium">{app.shortDesc}</p>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {isConnected ? (
                        <>
                          <span className={cn(
                            "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold",
                            isExpired ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-600"
                          )}>
                            {isExpired ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
                            {isExpired ? 'Expired' : 'Connected'}
                          </span>
                          {expiryInfo && !isExpired && (
                            <span className={cn(
                              "text-[11px] font-bold px-2.5 py-1 rounded-full border",
                              isNearExpiry
                                ? "bg-red-50 text-red-500 border-red-100"
                                : "bg-slate-50 text-slate-400 border-slate-100"
                            )}>
                              {expiryInfo}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-500 text-xs font-bold">
                          Not Connected
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <button
                      onClick={() => handleAuthorize(app.id)}
                      className={cn(
                        "px-6 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm flex items-center gap-2",
                        isConnected && !isExpired
                          ? "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          : "bg-brand-primary text-white hover:bg-brand-primary/90"
                      )}
                    >
                      {isConnected && !isExpired ? 'Re-authorize' : 'Authorize Account'}
                      <ExternalLink size={16} />
                    </button>

                    {isConnected && expiresAt && !isNaN(expiresAt) && (
                      <div className={cn(
                        "text-[10px] font-bold flex flex-col items-end",
                        isExpired || isNearExpiry ? "text-red-500" : "text-slate-400"
                      )}>
                        <span className="uppercase tracking-tighter text-[8px] opacity-70">Valid Until</span>
                        <span>{formatFullExpiry(expiresAt)}</span>
                      </div>
                    )}
                  </div>
                </div>

                {isConnected && Object.keys(credentials).length > 0 && (
                  <div className="bg-slate-50/50 rounded-2xl p-4 border border-slate-100/50">
                    <div className="flex items-center gap-2 mb-3">
                      <Key size={14} className="text-slate-400" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Environment Variables & Tokens</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {Object.entries(credentials).map(([key, value]) => {
                        const isToken = key.toLowerCase().includes('token') || key.toLowerCase().includes('secret');
                        return (
                          <div key={key} className="flex flex-col gap-1 bg-white p-2.5 rounded-xl border border-slate-100 shadow-sm overflow-hidden">
                            <span className="text-[10px] font-bold text-slate-400 truncate">{key}</span>
                            <span className="text-xs font-mono text-slate-600 truncate">
                              {isToken ? '••••••••••••••••' : String(value)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-3 text-[10px] text-slate-400 font-medium italic">
                      * These variables are automatically injected into the agent runner environment.
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// --- Auth Providers Component (Admin Facing) ---
function AuthProvidersAdmin() {
  const [groups, setGroups] = useState([]);
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showAppModal, setShowAppModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [editingApp, setEditingApp] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const [fetchedGroups, fetchedApps] = await Promise.all([
        catalogService.getAuthGroups(),
        catalogService.getAuthApps()
      ]);
      setGroups(fetchedGroups);
      setApps(fetchedApps);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const handleDeleteGroup = async (id) => {
    if (window.confirm('Delete this group? Apps inside it will lose their category.')) {
      await catalogService.deleteAuthGroup(id);
      fetchData();
    }
  };

  const handleDeleteApp = async (id) => {
    if (window.confirm('Delete this application mapping?')) {
      await catalogService.deleteAuthApp(id);
      fetchData();
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center p-12"><Loader2 className="animate-spin text-brand-primary" size={32} /></div>;
  }

  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center bg-white p-6 rounded-3xl border border-slate-100">
        <div>
          <h2 className="text-xl font-black text-slate-900">Provider Groups</h2>
          <p className="text-sm text-slate-500 font-medium">Categories for authentications (e.g., Google, LinkedIn).</p>
        </div>
        <button
          onClick={() => { setEditingGroup(null); setShowGroupModal(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white font-bold rounded-xl text-sm"
        >
          <Plus size={16} /> Add Group
        </button>
      </div>

      <div className="space-y-6">
        {groups.map(group => (
          <div key={group.id} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center text-slate-400">
                  <Shield size={20} />
                </div>
                <div>
                  <h3 className="font-black text-lg text-slate-900">{group.name}</h3>
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">ID: {group.id}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => { setEditingGroup(group); setShowGroupModal(true); }} className="p-2 text-slate-400 hover:text-brand-primary"><Edit size={16} /></button>
                <button onClick={() => handleDeleteGroup(group.id)} className="p-2 text-slate-400 hover:text-red-500"><Trash2 size={16} /></button>
                <div className="w-px h-6 bg-slate-100 mx-2" />
                <button
                  onClick={() => { setEditingApp({ groupId: group.id }); setShowAppModal(true); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-primary/10 text-brand-primary text-xs font-bold rounded-lg hover:bg-brand-primary/20"
                >
                  <Plus size={14} /> Add App
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {apps.filter(a => a.groupId === group.id).map(app => (
                <div key={app.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 relative group">
                  <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                    <button onClick={() => { setEditingApp(app); setShowAppModal(true); }} className="p-1.5 bg-white text-slate-400 hover:text-brand-primary rounded-lg shadow-sm"><Edit size={14} /></button>
                    <button onClick={() => handleDeleteApp(app.id)} className="p-1.5 bg-white text-slate-400 hover:text-red-500 rounded-lg shadow-sm"><Trash2 size={14} /></button>
                  </div>
                  <h4 className="font-bold text-slate-900 mb-1">{app.name}</h4>
                  <p className="text-xs text-slate-500 mb-3">{app.shortDesc}</p>
                </div>
              ))}
              {apps.filter(a => a.groupId === group.id).length === 0 && (
                <div className="col-span-full py-4 text-center text-sm font-medium text-slate-400 italic">
                  No applications mapped to this group.
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {showGroupModal && (
        <GroupModal
          group={editingGroup}
          onClose={() => setShowGroupModal(false)}
          onSuccess={() => { setShowGroupModal(false); fetchData(); }}
        />
      )}

      {showAppModal && (
        <AppModal
          app={editingApp}
          groups={groups}
          onClose={() => setShowAppModal(false)}
          onSuccess={() => { setShowAppModal(false); fetchData(); }}
        />
      )}
    </div>
  );
}

// --- Group Modal ---
function GroupModal({ group, onClose, onSuccess }) {
  const [formData, setFormData] = useState({
    id: group?.id || '',
    name: group?.name || '',
    order: group?.order || 0
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (group) {
      await catalogService.updateAuthGroup(group.id, formData);
    } else {
      await catalogService.createAuthGroup(formData.id, formData);
    }
    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white p-6 rounded-2xl w-full max-w-md shadow-2xl">
        <h2 className="text-xl font-black mb-4">{group ? 'Edit Group' : 'New Group'}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          {!group && (
            <div>
              <label className="text-xs font-bold text-slate-400">Group ID</label>
              <input required value={formData.id} onChange={e => setFormData({ ...formData, id: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} className="w-full mt-1 p-2 border rounded-lg" placeholder="e.g. linkedin" />
            </div>
          )}
          <div>
            <label className="text-xs font-bold text-slate-400">Name</label>
            <input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="w-full mt-1 p-2 border rounded-lg" placeholder="e.g. LinkedIn" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-400">Order</label>
            <input type="number" value={formData.order} onChange={e => setFormData({ ...formData, order: parseInt(e.target.value) })} className="w-full mt-1 p-2 border rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-4">
            <button type="button" onClick={onClose} className="px-4 py-2 font-bold text-slate-500">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-brand-primary text-white font-bold rounded-lg">Save</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// --- App Modal ---
function AppModal({ app, groups, onClose, onSuccess }) {
  const [formData, setFormData] = useState({
    id: app?.id || '',
    groupId: app?.groupId || groups[0]?.id || '',
    name: app?.name || '',
    shortDesc: app?.shortDesc || ''
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (app && app.id) {
      await catalogService.updateAuthApp(app.id, formData);
    } else {
      await catalogService.createAuthApp(formData.id, formData);
    }
    onSuccess();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div className="bg-white p-6 rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-black mb-4">{app?.name ? 'Edit App' : 'New App'}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            {!app?.name && (
              <div>
                <label className="text-xs font-bold text-slate-400">App ID (Unique)</label>
                <input required value={formData.id} onChange={e => setFormData({ ...formData, id: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} className="w-full mt-1 p-2 border rounded-lg" placeholder="e.g. linkedin_personal" />
              </div>
            )}
            <div className={app?.name ? "col-span-2" : ""}>
              <label className="text-xs font-bold text-slate-400">Group</label>
              <select value={formData.groupId} onChange={e => setFormData({ ...formData, groupId: e.target.value })} className="w-full mt-1 p-2 border rounded-lg font-medium">
                {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-400">App Name</label>
              <input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="w-full mt-1 p-2 border rounded-lg" placeholder="e.g. LinkedIn Personal Profile" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-400">Short Description</label>
              <input value={formData.shortDesc} onChange={e => setFormData({ ...formData, shortDesc: e.target.value })} className="w-full mt-1 p-2 border rounded-lg" placeholder="Used for profile posting" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <button type="button" onClick={onClose} className="px-4 py-2 font-bold text-slate-500">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-brand-primary text-white font-bold rounded-lg">Save Configuration</button>
          </div>
        </form>
      </div>
    </div>
  );
}

