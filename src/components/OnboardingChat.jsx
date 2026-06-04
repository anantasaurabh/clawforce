import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { doc, onSnapshot, collection } from 'firebase/firestore';
import { db } from '../firebase';
import { getUserAuthsPath } from '../constants/dbPaths';
import { configService, taskService, catalogService } from '../services/firestore';
import { 
  Bot, 
  Sparkles, 
  CheckCircle2, 
  X, 
  ChevronRight, 
  ArrowRight, 
  AlertCircle, 
  ArrowLeft, 
  Loader2, 
  HelpCircle
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export default function OnboardingChat() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [configData, setConfigData] = useState(null);
  const [userAuths, setUserAuths] = useState({});
  const [superAgentImage, setSuperAgentImage] = useState('');
  
  // Chat flow state
  // Steps: 
  // 0: Intro/Welcome
  // 1: Main Identity Input
  // 2: Target Audience (ICP) Generation Question
  // 3: Brand Voice Generation Question
  // 4: Visual Style Generation Question
  // 5: Connections (Facebook -> Instagram -> LinkedIn)
  // 6: Wrap-up / Completion
  const [currentStep, setCurrentStep] = useState(0);
  const [connectionSubStep, setConnectionSubStep] = useState('facebook'); // 'facebook' | 'instagram' | 'linkedin'
  
  const [messages, setMessages] = useState([]);
  const [companyInfoText, setCompanyInfoText] = useState('');
  const [saving, setSaving] = useState(false);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);
  
  const messagesEndRef = useRef(null);

  // Parse URL search parameters for OAuth redirects
  useEffect(() => {
    if (!currentUser) return;

    const searchParams = new URLSearchParams(window.location.search);
    const isOnboarding = searchParams.get('onboarding') === 'true';
    const paramStep = searchParams.get('step');
    const paramApp = searchParams.get('app');

    if (isOnboarding) {
      setIsOpen(true);
      if (paramStep === 'connections') {
        setCurrentStep(5);
        if (paramApp === 'facebook') {
          setConnectionSubStep('facebook');
        } else if (paramApp === 'instagram') {
          setConnectionSubStep('instagram');
        } else if (paramApp === 'linkedin_social') {
          setConnectionSubStep('linkedin');
        }
      }
    }
  }, [currentUser, location]);

  // Fetch Super Agent image
  useEffect(() => {
    const unsub = configService.subscribeGlobalVars(vars => {
      if (vars.SUPER_AGENT_IMAGE) setSuperAgentImage(vars.SUPER_AGENT_IMAGE);
    });
    return () => unsub();
  }, []);

  // Real-time listener for user configs
  useEffect(() => {
    if (!currentUser) return;

    const unsub = onSnapshot(doc(db, `artifacts/clwhq-001/userConfigs`, currentUser.uid), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setConfigData(data);
        
        // Auto open logic for first time users
        const searchParams = new URLSearchParams(window.location.search);
        const isOnboarding = searchParams.get('onboarding') === 'true';
        
        if (!data.onboardingStatus && !data.companyInfo && !isOnboarding) {
          setIsOpen(true);
        }
      } else {
        // Document doesn't exist, retrieve default which implies empty
        configService.getCompanyInfo(currentUser.uid).then(data => {
          setConfigData(data);
          setIsOpen(true);
        });
      }
    });

    return () => unsub();
  }, [currentUser]);

  // Real-time listener for user authorizations
  useEffect(() => {
    if (!currentUser) return;

    const authsPath = getUserAuthsPath(currentUser.uid);
    const authsRef = collection(db, authsPath);

    const unsubscribe = onSnapshot(authsRef, (snapshot) => {
      const authsMap = {};
      snapshot.forEach(doc => {
        authsMap[doc.id] = doc.data();
      });
      setUserAuths(authsMap);
    }, (err) => {
      console.warn('Authorizations listener error:', err);
    });

    return () => unsubscribe();
  }, [currentUser]);

  // Scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Initialize messages on mount or reset
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          sender: 'agent',
          text: "Hi! I'm your Clawforce Super Agent. Let's set up your business identity and channels so our AI agents can start working for you! It only takes a couple of minutes."
        }
      ]);
    }
  }, [isOpen]);

  // Handle step transitions
  const addAgentMessage = (text) => {
    setMessages(prev => [...prev, { sender: 'agent', text }]);
  };

  const addUserMessage = (text) => {
    setMessages(prev => [...prev, { sender: 'user', text }]);
  };

  const handleStart = () => {
    addUserMessage("Let's Start!");
    setTimeout(() => {
      addAgentMessage("Excellent! First, tell me about your business. What do you sell, and what is your overall mission? (Your core identity will be saved in Settings)");
      setCurrentStep(1);
    }, 600);
  };

  const handleSaveIdentity = async () => {
    if (!companyInfoText.trim()) return;
    setSaving(true);
    try {
      addUserMessage(`My Business details: ${companyInfoText.substring(0, 100)}${companyInfoText.length > 100 ? '...' : ''}`);
      await configService.updateCompanyInfo(currentUser.uid, { companyInfo: companyInfoText });
      
      setTimeout(() => {
        addAgentMessage("Great! I've saved your Main Identity to settings. Now, let's define your Target Audience. I can assign a task to our Marketing Strategist agent to generate a detailed Ideal Customer Profile (ICP) for you. The task will be visible on the Taskboard.");
        setCurrentStep(2);
        setSaving(false);
      }, 600);
    } catch (err) {
      console.error(err);
      addAgentMessage("Oops, I had trouble saving that. Could you try again?");
      setSaving(false);
    }
  };

  const handleGenerateICP = async () => {
    setSaving(true);
    try {
      addUserMessage("Yes, generate Target Audience (ICP).");
      
      const title = 'Marketing Strategist: Building Target Audience';
      const prompt = `Build a detailed Ideal Customer Profile (ICP) based on the following company information:\n\n${companyInfoText || configData?.companyInfo}\n\nOutput the final ICP in markdown format. Use the skill 'post-marketing-strategy' with field='icp'.`;

      await taskService.createOperation(
        currentUser.uid,
        'marketing-strategist',
        title,
        prompt,
        {
          companyInfo: companyInfoText || configData?.companyInfo || '',
          targetField: 'icp'
        }
      );

      setTimeout(() => {
        addAgentMessage("Awesome! I've scheduled a task for the Marketing Strategist to build your Ideal Customer Profile. You can track it on the Taskboard.\n\nNext, what about Brand Voice? Shall we have the strategist define guidelines for how your brand speaks?");
        setCurrentStep(3);
        setSaving(false);
      }, 600);
    } catch (err) {
      console.error(err);
      addAgentMessage("Failed to schedule the task. Let's move to the next step.");
      setSaving(false);
    }
  };

  const handleSkipICP = () => {
    addUserMessage("Skip Target Audience for now.");
    setTimeout(() => {
      addAgentMessage("No problem! You can always generate or update it later in System Settings.\n\nNext, what about Brand Voice? Shall we have the strategist define guidelines for how your brand speaks?");
      setCurrentStep(3);
    }, 600);
  };

  const handleGenerateBrandVoice = async () => {
    setSaving(true);
    try {
      addUserMessage("Yes, generate Brand Voice guidelines.");
      
      const title = 'Marketing Strategist: Crafting Brand Voice';
      const prompt = `Craft detailed Brand Guidelines (Voice, Tone, Personality) based on the following company information:\n\n${companyInfoText || configData?.companyInfo}\n\nOutput the final guidelines in markdown format. Use the skill 'post-marketing-strategy' with field='brandInfo'.`;

      await taskService.createOperation(
        currentUser.uid,
        'marketing-strategist',
        title,
        prompt,
        {
          companyInfo: companyInfoText || configData?.companyInfo || '',
          targetField: 'brand'
        }
      );

      setTimeout(() => {
        addAgentMessage("Scribbled it down! The strategist is on it. Now, the final strategy piece is Visual Style. Should I define the creative direction, color palettes, and guidelines for images generated by our creators?");
        setCurrentStep(4);
        setSaving(false);
      }, 600);
    } catch (err) {
      console.error(err);
      addAgentMessage("Failed to schedule the brand voice task. Let's proceed.");
      setSaving(false);
    }
  };

  const handleSkipBrandVoice = () => {
    addUserMessage("Skip Brand Voice for now.");
    setTimeout(() => {
      addAgentMessage("Noted! You can customize your Brand Voice guidelines in Settings at any time.\n\nFinally, what about Visual Style? Should I define the creative direction, color palettes, and guidelines for images generated by our creators?");
      setCurrentStep(4);
    }, 600);
  };

  const handleGenerateVisuals = async () => {
    setSaving(true);
    try {
      addUserMessage("Yes, generate Visual Style guidelines.");

      const title = 'Marketing Strategist: Defining Visual Style';
      const prompt = `Define detailed Visual Style Guidelines (Image style, color palette, creative direction) based on the following company information:\n\n${companyInfoText || configData?.companyInfo}\n\nInclude examples or descriptions of ideal visuals. Output in markdown format. Use the skill 'post-marketing-strategy' with field='imageGuidelines'.`;

      await taskService.createOperation(
        currentUser.uid,
        'marketing-strategist',
        title,
        prompt,
        {
          companyInfo: companyInfoText || configData?.companyInfo || '',
          targetField: 'visuals'
        }
      );

      setTimeout(() => {
        addAgentMessage("Task created! Now that we have kicked off the identity setup, let's configure your marketing channels. Let's connect your Facebook page.");
        setCurrentStep(5);
        setConnectionSubStep('facebook');
        setSaving(false);
      }, 600);
    } catch (err) {
      console.error(err);
      addAgentMessage("Failed to schedule visual guidelines task. Moving forward.");
      setSaving(false);
    }
  };

  const handleSkipVisuals = () => {
    addUserMessage("Skip Visual Style for now.");
    setTimeout(() => {
      addAgentMessage("Understood! You can write guidelines or use templates for visual styles later.\n\nNow, let's configure your marketing channels. Let's start with Facebook.");
      setCurrentStep(5);
      setConnectionSubStep('facebook');
    }, 600);
  };

  const handleAuthorizeChannel = async (appId) => {
    try {
      const currentUrl = window.location.origin + window.location.pathname + '?onboarding=true&step=connections&app=' + appId;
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

  const handleConnectionNext = (skipped = false) => {
    if (connectionSubStep === 'facebook') {
      if (skipped) {
        addUserMessage("Skip Facebook Page connection.");
        addAgentMessage("You can connect it via settings later.\n\nNow, let's connect your Instagram account.");
      } else {
        addUserMessage("Connected Facebook page successfully!");
        addAgentMessage("Awesome! Facebook connected. Now, let's connect your Instagram account.");
      }
      setConnectionSubStep('instagram');
    } else if (connectionSubStep === 'instagram') {
      if (skipped) {
        addUserMessage("Skip Instagram connection.");
        addAgentMessage("You can connect it via settings later.\n\nNext, let's connect your LinkedIn page or profile.");
      } else {
        addUserMessage("Connected Instagram successfully!");
        addAgentMessage("Perfect! Instagram connected. Next, let's connect your LinkedIn page or profile.");
      }
      setConnectionSubStep('linkedin');
    } else if (connectionSubStep === 'linkedin') {
      if (skipped) {
        addUserMessage("Skip LinkedIn connection.");
      } else {
        addUserMessage("Connected LinkedIn successfully!");
      }
      addAgentMessage("All done! Your business identity is enroute, tasks have been created, and connections are ready. You are fully set up to use Clawforce HQ!");
      setCurrentStep(6);
    }
  };

  const handleCompleteOnboarding = async () => {
    setSaving(true);
    try {
      await configService.updateCompanyInfo(currentUser.uid, { onboardingStatus: 'completed' });
      setIsOpen(false);
      // Clean query params
      navigate(window.location.pathname, { replace: true });
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleCloseClick = () => {
    setShowSkipConfirm(true);
  };

  const handleConfirmSkip = async () => {
    setSaving(true);
    try {
      await configService.updateCompanyInfo(currentUser.uid, { onboardingStatus: 'skipped' });
      setShowSkipConfirm(false);
      setIsOpen(false);
      navigate(window.location.pathname, { replace: true });
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
      
      {/* Skip confirmation modal */}
      {showSkipConfirm && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl max-w-sm w-full text-center space-y-6 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/20">
              <HelpCircle size={24} />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-black text-white">Skip onboarding?</h3>
              <p className="text-xs text-slate-400 leading-relaxed font-medium">
                Are you sure you want to exit the setup flow? You will need to manually configure your company details and connections in the Settings panel later.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setShowSkipConfirm(false)}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
              >
                No, Continue
              </button>
              <button
                onClick={handleConfirmSkip}
                disabled={saving}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-1"
              >
                {saving && <Loader2 size={12} className="animate-spin" />}
                Yes, Skip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Drawer panel */}
      <div className="w-full md:w-[440px] h-full bg-slate-950/98 border-l border-slate-800 text-white flex flex-col shadow-2xl animate-in slide-in-from-right duration-500">
        
        {/* Header */}
        <header className="px-6 py-5 border-b border-slate-900 flex items-center justify-between shrink-0 bg-gradient-to-r from-emerald-500/5 to-teal-500/5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-800 border border-slate-700/80 flex items-center justify-center shadow-inner">
              {superAgentImage ? (
                <img src={superAgentImage} alt="Super Agent" className="w-full h-full object-cover" />
              ) : (
                <Bot size={20} className="text-emerald-400" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-widest text-white flex items-center gap-1.5">
                Super Agent <Sparkles size={12} className="text-emerald-400" />
              </h2>
              <p className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">Clawforce HQ Onboarding</p>
            </div>
          </div>
          <button
            onClick={handleCloseClick}
            className="p-1.5 hover:bg-slate-900 border border-transparent hover:border-slate-800 rounded-lg transition-colors text-slate-400 hover:text-white"
          >
            <X size={16} />
          </button>
        </header>

        {/* Messages chat-feed */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4 no-scrollbar">
          {messages.map((msg, idx) => {
            const isAgent = msg.sender === 'agent';
            return (
              <div 
                key={idx} 
                className={cn(
                  "flex items-start gap-3 max-w-[85%] animate-in fade-in slide-in-from-bottom-2 duration-300",
                  isAgent ? "mr-auto" : "ml-auto flex-row-reverse"
                )}
              >
                {isAgent && (
                  <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-800 border border-slate-700 shrink-0 flex items-center justify-center shadow">
                    {superAgentImage ? (
                      <img src={superAgentImage} alt="Super Agent" className="w-full h-full object-cover" />
                    ) : (
                      <Bot size={16} className="text-emerald-400" />
                    )}
                  </div>
                )}
                <div 
                  className={cn(
                    "px-4 py-3 rounded-2xl text-xs leading-relaxed font-semibold",
                    isAgent 
                      ? "bg-slate-900 text-slate-200 rounded-tl-sm border border-slate-800/80" 
                      : "bg-emerald-600 text-white rounded-tr-sm shadow-md"
                  )}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Dynamic Input / Action area */}
        <div className="p-6 border-t border-slate-900 bg-slate-950 shrink-0">
          
          {/* Step 0: Welcome Screen */}
          {currentStep === 0 && (
            <div className="flex gap-3">
              <button
                onClick={handleCloseClick}
                className="flex-1 py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-400 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
              >
                Skip Setup
              </button>
              <button
                onClick={handleStart}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-1 group"
              >
                Let's Start
                <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          )}

          {/* Step 1: Main Identity text input */}
          {currentStep === 1 && (
            <div className="space-y-4">
              <textarea
                value={companyInfoText}
                onChange={(e) => setCompanyInfoText(e.target.value)}
                placeholder="Describe your business mission, products, services, tone, values, target customers..."
                rows={4}
                className="w-full px-4 py-3 bg-slate-900 border border-slate-800 rounded-2xl text-xs font-semibold text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 transition-all resize-none"
              />
              <button
                onClick={handleSaveIdentity}
                disabled={saving || !companyInfoText.trim()}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-1.5"
              >
                {saving ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
                Save & Continue
              </button>
            </div>
          )}

          {/* Step 2: Target Audience Generation */}
          {currentStep === 2 && (
            <div className="flex flex-col gap-2.5">
              <button
                onClick={handleGenerateICP}
                disabled={saving}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-1.5"
              >
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                Generate Target Audience (ICP)
              </button>
              <button
                onClick={handleSkipICP}
                disabled={saving}
                className="w-full py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-400 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
              >
                Skip / Do Later
              </button>
            </div>
          )}

          {/* Step 3: Brand Guidelines Generation */}
          {currentStep === 3 && (
            <div className="flex flex-col gap-2.5">
              <button
                onClick={handleGenerateBrandVoice}
                disabled={saving}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-1.5"
              >
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                Generate Brand Voice Guidelines
              </button>
              <button
                onClick={handleSkipBrandVoice}
                disabled={saving}
                className="w-full py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-400 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
              >
                Skip / Do Later
              </button>
            </div>
          )}

          {/* Step 4: Visual Style Guidelines Generation */}
          {currentStep === 4 && (
            <div className="flex flex-col gap-2.5">
              <button
                onClick={handleGenerateVisuals}
                disabled={saving}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-1.5"
              >
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                Generate Visual Style Guidelines
              </button>
              <button
                onClick={handleSkipVisuals}
                disabled={saving}
                className="w-full py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-400 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
              >
                Skip / Do Later
              </button>
            </div>
          )}

          {/* Step 5: Connection Setup */}
          {currentStep === 5 && (
            <div className="space-y-4">
              
              {/* Facebook Connection Substep */}
              {connectionSubStep === 'facebook' && (
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Connect Facebook Page</p>
                  
                  {userAuths['facebook'] ? (
                    <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-emerald-500 fill-current" viewBox="0 0 24 24"><path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z"/></svg>
                        <span className="text-xs font-bold text-slate-300">Facebook Connected</span>
                      </div>
                      <span className="text-[9px] font-black text-emerald-500 uppercase bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">Active</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAuthorizeChannel('facebook')}
                      className="w-full py-3 bg-slate-900 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-3.5 h-3.5 text-sky-500 fill-current" viewBox="0 0 24 24"><path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z"/></svg>
                      Authorize Facebook Account
                    </button>
                  )}

                  <div className="flex gap-2.5 pt-2">
                    <button
                      onClick={() => handleConnectionNext(true)}
                      className="flex-1 py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-500 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
                    >
                      Skip Connection
                    </button>
                    <button
                      onClick={() => handleConnectionNext(false)}
                      disabled={!userAuths['facebook']}
                      className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1"
                    >
                      Next Connection
                      <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              )}

              {/* Instagram Connection Substep */}
              {connectionSubStep === 'instagram' && (
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Connect Instagram Account</p>
                  
                  {userAuths['instagram'] ? (
                    <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
                        <span className="text-xs font-bold text-slate-300">Instagram Connected</span>
                      </div>
                      <span className="text-[9px] font-black text-emerald-500 uppercase bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">Active</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAuthorizeChannel('instagram')}
                      className="w-full py-3 bg-slate-900 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-3.5 h-3.5 text-pink-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
                      Authorize Instagram Account
                    </button>
                  )}

                  <div className="flex gap-2.5 pt-2">
                    <button
                      onClick={() => handleConnectionNext(true)}
                      className="flex-1 py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-500 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
                    >
                      Skip Connection
                    </button>
                    <button
                      onClick={() => handleConnectionNext(false)}
                      disabled={!userAuths['instagram']}
                      className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1"
                    >
                      Next Connection
                      <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              )}

              {/* LinkedIn Connection Substep */}
              {connectionSubStep === 'linkedin' && (
                <div className="space-y-3">
                  <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Connect LinkedIn Account</p>
                  
                  {userAuths['linkedin_social'] ? (
                    <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-emerald-500 fill-current" viewBox="0 0 24 24"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg>
                        <span className="text-xs font-bold text-slate-300">LinkedIn Connected</span>
                      </div>
                      <span className="text-[9px] font-black text-emerald-500 uppercase bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">Active</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAuthorizeChannel('linkedin_social')}
                      className="w-full py-3 bg-slate-900 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-3.5 h-3.5 text-blue-500 fill-current" viewBox="0 0 24 24"><path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/></svg>
                      Authorize LinkedIn Account
                    </button>
                  )}

                  <div className="flex gap-2.5 pt-2">
                    <button
                      onClick={() => handleConnectionNext(true)}
                      className="flex-1 py-3 bg-slate-900 border border-slate-800 hover:bg-slate-850 text-slate-500 rounded-xl text-xs font-black uppercase tracking-wider transition-all"
                    >
                      Skip Connection
                    </button>
                    <button
                      onClick={() => handleConnectionNext(false)}
                      disabled={!userAuths['linkedin_social']}
                      className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1"
                    >
                      Finish Onboarding
                      <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 6: Onboarding Complete Screen */}
          {currentStep === 6 && (
            <button
              onClick={handleCompleteOnboarding}
              disabled={saving}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-emerald-600/10 flex items-center justify-center gap-1.5"
            >
              {saving ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
              Complete Setup & Go to Dashboard
            </button>
          )}

        </div>

      </div>
    </div>
  );
}
