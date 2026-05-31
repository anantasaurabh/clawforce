import React, { useState, useEffect, useRef } from 'react';
import { X, Check, FileText, Activity, List, Play, Terminal, Copy, Trash2, CheckCircle2, Clock, AlertCircle, Zap, MessageSquare, Send, RotateCcw, StopCircle, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { collection, onSnapshot, query, orderBy, serverTimestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import { COLLECTIONS } from '../constants/dbPaths';
import { missionService, taskService } from '../services/firestore';
import { useAuth } from '../contexts/AuthContext';
import TaskDetailsModal from './TaskDetailsModal';

function cn(...inputs) {
  return inputs.filter(Boolean).join(' ');
}

export default function MissionDetails({ mission, onClose, onUpdate }) {
  const { currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState('plan'); // 'analytics', 'plan', 'tasks', 'logs'
  const [isUpdating, setIsUpdating] = useState(false);
  const [logs, setLogs] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [agents, setAgents] = useState({});
  const [copying, setCopying] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteTasks, setDeleteTasks] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const logsEndRef = useRef(null);

  // Detail Modal State for selected Task
  const [selectedTask, setSelectedTask] = useState(null);

  const [missionPosts, setMissionPosts] = useState([]);

  // Subscribe to mission posts
  useEffect(() => {
    if (!mission?.id) return;
    const postsRef = collection(db, 'artifacts/clwhq-001/public/data/pending_posts');
    const q = query(postsRef, where('parent_mission_id', '==', mission.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setMissionPosts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => {
      console.error("Error subscribing to mission posts:", error);
    });
    return () => unsubscribe();
  }, [mission?.id]);

  // Reactive Auto-Completion & Scheduled Transition Trigger
  useEffect(() => {
    if (!mission?.id || !tasks.length || isUpdating) return;
    
    const activeStatuses = ['In-Progress', 'Scheduled', 'Approved'];
    if (!activeStatuses.includes(mission.status)) return;
    
    // Check if all child tasks are completed
    const allTasksCompleted = tasks.every(t => t.status === 'completed');
    if (!allTasksCompleted) return;

    // Filter posts for this mission
    // Active scheduled posts have status !== 'completed'
    const activePosts = missionPosts.filter(p => p.status !== 'completed');

    if (activePosts.length === 0) {
      // Transition mission to Completed automatically!
      const autoCompleted = async () => {
        setIsUpdating(true);
        try {
          console.log(`Auto-completing mission ${mission.id} because all tasks are done and no active scheduled posts remain.`);
          await missionService.updateMission(mission.id, { status: 'Completed' });
          if (onUpdate) {
            onUpdate({ ...mission, status: 'Completed' });
          }
        } catch (err) {
          console.error("Auto-completion failed:", err);
        } finally {
          setIsUpdating(false);
        }
      };
      autoCompleted();
    } else if (mission.status !== 'Scheduled') {
      // If there are future active scheduled posts and the mission is not yet marked as Scheduled, transition to Scheduled!
      const markAsScheduled = async () => {
        setIsUpdating(true);
        try {
          console.log(`Transitioning mission ${mission.id} to Scheduled because posts are scheduled in the future.`);
          await missionService.updateMission(mission.id, { status: 'Scheduled' });
          if (onUpdate) {
            onUpdate({ ...mission, status: 'Scheduled' });
          }
        } catch (err) {
          console.error("Transition to Scheduled failed:", err);
        } finally {
          setIsUpdating(false);
        }
      };
      markAsScheduled();
    }
  }, [tasks, missionPosts, mission?.status, mission?.id, isUpdating]);

  const getScheduledCountdown = () => {
    if (!missionPosts.length) return '';
    const futurePosts = missionPosts
      .filter(p => p.status !== 'completed' && p.scheduledAt)
      .map(p => {
        const sec = p.scheduledAt.seconds ? p.scheduledAt.seconds * 1000 : new Date(p.scheduledAt).getTime();
        return sec;
      })
      .filter(t => t > Date.now())
      .sort((a, b) => a - b);

    if (futurePosts.length === 0) return '';
    const nextPostTime = futurePosts[0];
    const diffMs = nextPostTime - Date.now();
    const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) {
      return `Starts in ${diffDays} day${diffDays > 1 ? 's' : ''}`;
    } else {
      return `Starts in ${diffHours} hour${diffHours > 1 ? 's' : ''}`;
    }
  };

  // Subscribe to agents
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, COLLECTIONS.AGENTS), (snapshot) => {
      const agentMap = {};
      snapshot.docs.forEach(doc => {
        agentMap[doc.id] = doc.data();
      });
      setAgents(agentMap);
    }, (error) => {
      console.error("Error subscribing to agents:", error);
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to child tasks
  useEffect(() => {
    if (!mission?.id) return;
    const unsubscribe = taskService.subscribeMissionTasks(mission.id, (newTasks) => {
      setTasks(newTasks);
    });
    return () => unsubscribe();
  }, [mission?.id]);

  // Markdown strategic plan editor states
  const [isEditingPlan, setIsEditingPlan] = useState(false);
  const [planContent, setPlanContent] = useState(mission.plan_doc || '');

  // Synchronize editor content when mission doc changes
  useEffect(() => {
    setPlanContent(mission.plan_doc || '');
    setIsEditingPlan(false);
  }, [mission.id, mission.plan_doc]);

  const getStatusColor = (status) => {
    switch (status) {
      case 'Planning': return 'text-amber-500 bg-amber-50 border border-amber-200';
      case 'WaitingApproval': return 'text-purple-500 bg-purple-50 border border-purple-200';
      case 'Waiting': return 'text-orange-500 bg-orange-50 border border-orange-200';
      case 'Assigning': return 'text-indigo-500 bg-indigo-50 border border-indigo-200';
      case 'In-Progress': return 'text-blue-500 bg-blue-50 border border-blue-200';
      case 'Scheduled': return 'text-sky-500 bg-sky-50 border border-sky-200';
      case 'Completed': return 'text-green-500 bg-green-50 border border-green-200';
      case 'Rejected': return 'text-red-500 bg-red-50 border border-red-200';
      case 'Failed': return 'text-rose-500 bg-rose-50 border border-rose-200';
      default: return 'text-slate-500 bg-slate-50 border border-slate-200';
    }
  };

  const getTaskAssetBadge = (task) => {
    const agentId = task.agentId?.toLowerCase() || '';
    
    if (agentId.includes('creator') || agentId.includes('generator') || agentId === 'pictor') {
      let label = 'Asset Created';
      let icon = FileText;
      
      if (agentId.includes('image') || agentId === 'pictor') {
        label = 'Image Generated';
      } else if (agentId.includes('video')) {
        label = 'Video Generated';
      }
      
      const mediaUrl = task.mediaUrl || task.metadata?.mediaUrl || task.metadata?.refImageUrl || null;
      
      return {
        label,
        icon,
        linkText: mediaUrl ? 'View Asset ↗' : 'Media Library ↗',
        linkUrl: mediaUrl || '/media',
        isExternal: mediaUrl !== null
      };
    }
    
    return null;
  };

  const handleSavePlan = async () => {
    setIsUpdating(true);
    try {
      await missionService.updateMission(mission.id, { plan_doc: planContent });
      setIsEditingPlan(false);
      onUpdate({ ...mission, plan_doc: planContent });
    } catch (err) {
      console.error("Failed to save edited plan", err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleApproveWithSave = async () => {
    setIsUpdating(true);
    try {
      const updatedData = {
        plan_doc: planContent,
        status: 'Approved'
      };
      await missionService.updateMission(mission.id, updatedData);
      onUpdate({ ...mission, ...updatedData });
      setIsEditingPlan(false);
    } catch (err) {
      console.error("Failed to approve mission", err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCopyLogs = () => {
    if (!logs.length) return;

    const logText = logs.map(log => {
      const timestamp = log.timestamp?.seconds
        ? `[${new Date(log.timestamp.seconds * 1000).toLocaleTimeString([], { hour12: false })}] `
        : '';
      return `${timestamp}${log.content}`;
    }).join('\n');

    navigator.clipboard.writeText(logText).then(() => {
      setCopying(true);
      setTimeout(() => setCopying(false), 2000);
    });
  };

  useEffect(() => {
    if (!mission?.id) return;

    const unsubscribe = missionService.subscribeMissionLogs(mission.id, (newLogs) => {
      setLogs(newLogs);
    });

    return () => unsubscribe();
  }, [mission?.id]);

  useEffect(() => {
    if (activeTab === 'logs' && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, activeTab]);


  const handleReject = async () => {
    setIsUpdating(true);
    try {
      const updatedData = { status: 'Rejected' };
      await missionService.updateMission(mission.id, updatedData);
      onUpdate({ ...mission, ...updatedData });
    } catch (err) {
      console.error("Failed to reject mission", err);
    } finally {
      setIsUpdating(false);
    }
  };
  const handleRestart = async () => {
    setIsUpdating(true);
    try {
      const updatedData = {
        status: 'Planning',
        plan_doc: null,
        error: null,
        progress: 0
      };
      await missionService.updateMission(mission.id, updatedData);
      onUpdate({ ...mission, ...updatedData });
    } catch (err) {
      console.error("Failed to restart mission", err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      if (deleteTasks) {
        const associatedTasks = await taskService.getMissionTasks(mission.id);
        for (const task of associatedTasks) {
          await taskService.deleteTask(task.id);
        }
      }
      await missionService.deleteMission(mission.id);
      onClose();
    } catch (err) {
      console.error("Failed to delete mission", err);
    } finally {
      setIsDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const isFailed = mission.status?.toLowerCase() === 'failed';
  const isCompleted = mission.status?.toLowerCase() === 'completed' || mission.status?.toLowerCase() === 'success';

  return (
    <div className="flex-1 flex flex-col h-full bg-white relative">
      {/* Delete Modal */}
      {showDeleteModal && (
        <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in duration-200 border border-slate-100">
            <div className="flex items-center gap-3 text-rose-600 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Delete Mission?</h3>
            </div>
            <p className="text-sm text-slate-500 mb-6 leading-relaxed">
              Are you sure you want to delete <strong>"{mission.title}"</strong>? This action cannot be undone.
            </p>

            <label className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-100 transition-colors mb-6">
              <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${deleteTasks ? 'bg-rose-600 border-rose-600' : 'bg-white border-slate-200'}`}>
                {deleteTasks && <Check size={14} className="text-white" />}
              </div>
              <input
                type="checkbox"
                className="hidden"
                checked={deleteTasks}
                onChange={(e) => setDeleteTasks(e.target.checked)}
              />
              <div className="flex flex-col text-left flex-1">
                <span className="text-sm font-bold text-slate-800">Also Delete all associated Tasks</span>
                <span className="text-[10px] text-slate-400">Cleans up the task board</span>
              </div>
            </label>

            <div className="flex gap-3 justify-end">
              <button
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2.5 border border-slate-200 text-slate-700 rounded-xl text-sm font-medium hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                disabled={isDeleting}
                onClick={handleDelete}
                className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors flex items-center gap-2"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="p-3 pb-1 border-b border-slate-100 flex items-start justify-between bg-slate-50">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <h2 className="font-bold text-xl text-slate-900">{mission.title}</h2>
            <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${getStatusColor(mission.status)}`}>
              {mission.status === 'Planning' ? 'Planning (Plan Mode)' :
                mission.status === 'Assigning' ? 'Assigning (Task Mode)' :
                  mission.status}
            </span>
            {mission.status === 'Scheduled' && (() => {
              const cd = getScheduledCountdown();
              return cd ? (
                <span className="px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider bg-sky-50 text-sky-600 border border-sky-200 flex items-center gap-1 animate-pulse">
                  ⏳ {cd}
                </span>
              ) : null;
            })()}
            {isFailed && (
              <button
                onClick={handleRestart}
                disabled={isUpdating}
                className="px-2 py-1 bg-rose-50 text-rose-600 border border-rose-200 rounded hover:bg-rose-100 text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1 disabled:opacity-50"
              >
                Retry
              </button>
            )}
            {isCompleted && (
              <button
                onClick={handleRestart}
                disabled={isUpdating}
                className="px-2 py-1 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded hover:bg-emerald-100 text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1 disabled:opacity-50"
              >
                Restart
              </button>
            )}
          </div>
          <div className="hidden flex items-center gap-4 text-xs font-medium text-slate-500">
            <span className="bg-white px-2 py-1 border border-slate-200 rounded">Budget: ${mission.budget_cap}</span>
            <span className="bg-white px-2 py-1 border border-slate-200 rounded">Auto-Pilot: {mission.autoPilotMode ? 'ON' : 'OFF'}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowDeleteModal(true)}
            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            title="Delete Mission"
          >
            <Trash2 size={20} />
          </button>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors">
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center px-6 border-b border-slate-100">
        <button
          onClick={() => setActiveTab('analytics')}
          className={`flex items-center gap-2 py-4 px-2 border-b-2 text-sm font-medium transition-colors ${activeTab === 'analytics' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          <Activity size={16} /> Analytics
        </button>
        <button
          onClick={() => setActiveTab('plan')}
          className={`flex items-center gap-2 py-4 px-4 border-b-2 text-sm font-medium transition-colors ${activeTab === 'plan' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          <FileText size={16} /> Strategic Plan
        </button>
        <button
          onClick={() => setActiveTab('tasks')}
          className={`flex items-center gap-2 py-4 px-2 border-b-2 text-sm font-medium transition-colors ${activeTab === 'tasks' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          <List size={16} /> Task Tree
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`flex items-center gap-2 py-4 px-4 border-b-2 text-sm font-medium transition-colors ${activeTab === 'logs' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          <Terminal size={16} /> Logs
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-0 bg-slate-50/50">
        {activeTab === 'plan' && (
          <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
            {mission.status === 'WaitingApproval' && (
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-3 mb-1">
                <div className="flex items-center gap-1.5 bg-slate-100/80 p-1 rounded-xl">
                  <button
                    onClick={() => setIsEditingPlan(false)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ${!isEditingPlan ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    Preview Plan
                  </button>
                  <button
                    onClick={() => setIsEditingPlan(true)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ${isEditingPlan ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                  >
                    Edit Plan
                  </button>
                </div>
                {isEditingPlan && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setPlanContent(mission.plan_doc || '');
                        setIsEditingPlan(false);
                      }}
                      disabled={isUpdating}
                      className="px-3 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSavePlan}
                      disabled={isUpdating}
                      className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 shadow-sm"
                    >
                      Save Draft
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="bg-white  border border-slate-200 shadow-sm overflow-hidden">
              {isEditingPlan ? (
                <div className="bg-slate-50/50 border-b border-slate-200/60 flex items-center px-6 py-3 justify-between">
                  <span className="text-xs text-slate-500 font-bold uppercase tracking-wider">Strategic Plan Editor (Markdown Support)</span>
                </div>
              ) : null}
              <div className={`p-6 ${isEditingPlan ? 'p-0' : ''}`}>
                {isEditingPlan ? (
                  <textarea
                    value={planContent}
                    onChange={(e) => setPlanContent(e.target.value)}
                    placeholder="Write your strategic plan in markdown..."
                    className="w-full min-h-[450px] p-6 focus:outline-none font-mono text-sm leading-relaxed border-0 bg-slate-50/20 text-slate-800 resize-y"
                    style={{ fontFamily: "Menlo, Monaco, Consolas, 'Courier New', monospace" }}
                  />
                ) : mission.plan_doc ? (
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
                        blockquote: ({ node, ...props }) => <blockquote className="pl-4 border-l-4 border-slate-200 italic text-slate-500 my-4" {...props} />,
                      }}
                    >
                      {mission.plan_doc}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-slate-400 italic">No strategic plan generated yet.</p>
                )}
              </div>
            </div>

            {mission.status === 'WaitingApproval' && (
              <div className="flex items-center gap-4 p-4 bg-white border border-slate-200 rounded-xl shadow-sm">
                <div className="flex-1">
                  <h4 className="font-bold text-slate-800 text-sm">Action Required</h4>
                  <p className="text-xs text-slate-500">Please review the strategic plan and approve to begin execution.</p>
                </div>
                <button
                  onClick={handleReject}
                  disabled={isUpdating}
                  className="px-4 py-2 border border-red-200 text-red-500 hover:bg-red-50 rounded-lg text-sm font-bold transition-colors disabled:opacity-50"
                >
                  Reject Plan
                </button>
                <button
                  onClick={handleApproveWithSave}
                  disabled={isUpdating}
                  className="px-6 py-2 bg-brand-primary text-white hover:bg-brand-primary/90 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors disabled:opacity-50 shadow-md"
                >
                  <Play size={16} />
                  Approve & Launch
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'analytics' && (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shadow-sm">
              <Activity size={24} className="text-slate-300" />
            </div>
            <p className="text-sm font-medium">Analytics aggregation will appear here once tasks are active.</p>
          </div>
        )}

        {activeTab === 'tasks' && (
          <div className="max-w-4xl mx-auto w-full p-4">
            {tasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400 space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shadow-sm">
                  <List size={24} className="text-slate-300" />
                </div>
                <div className="text-center space-y-1">
                  <p className="text-sm font-bold text-slate-800">No active tasks found</p>
                  <p className="text-xs text-slate-400">Child tasks will appear here as the campaign executes.</p>
                </div>
              </div>
            ) : (
              <div className="relative pl-6 pr-2 border-l-2 border-slate-200 space-y-8 py-2">
                {tasks.map((task, idx) => {
                  const agentInfo = agents[task.agentId] || {};
                  const taskPost = missionPosts.find(p => p.taskId === task.id);

                  // Status config
                  const statusConfigs = {
                    completed: { bg: 'bg-emerald-50 text-emerald-700 border-emerald-100', text: 'Completed', icon: CheckCircle2 },
                    'in-progress': { bg: 'bg-amber-50 text-amber-700 border-amber-100 animate-pulse', text: 'In Progress', icon: Activity },
                    enqueued: { bg: 'bg-blue-50 text-blue-700 border-blue-100', text: 'Enqueued', icon: Clock },
                    failed: { bg: 'bg-red-50 text-red-700 border-red-100', text: 'Failed', icon: AlertCircle },
                    cancelled: { bg: 'bg-slate-50 text-slate-500 border-slate-200', text: 'Cancelled', icon: X }
                  };
                  const status = task.status || 'enqueued';
                  const sConf = statusConfigs[status] || { bg: 'bg-slate-50 text-slate-400 border-slate-100', text: status, icon: Clock };
                  const StatusIcon = sConf.icon;

                  return (
                    <div key={task.id} className="relative group">
                      {/* Timeline Node Connector */}
                      <span className={`absolute -left-[33px] top-4 w-4 h-4 rounded-full border-4 border-white shadow-sm transition-all duration-300 z-10 ${status === 'completed' ? 'bg-emerald-500 scale-110 shadow-emerald-500/20' :
                        status === 'in-progress' ? 'bg-amber-500 scale-125 shadow-amber-500/20 animate-ping' :
                          status === 'failed' ? 'bg-red-500 shadow-red-500/20' : 'bg-slate-300'
                        }`} />

                      {status === 'in-progress' && (
                        <span className="absolute -left-[33px] top-4 w-4 h-4 rounded-full border-4 border-white bg-amber-500 scale-110 shadow-sm z-10" />
                      )}

                      {/* Card Content */}
                      <div
                        onClick={() => setSelectedTask(task)}
                        className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md hover:border-indigo-500/40 cursor-pointer transition-all duration-300 flex items-start gap-4"
                      >
                        {/* Agent Avatar / Platform Icon */}
                        <div className="w-12 h-16 rounded-xl border-0 border-slate-100 flex items-center justify-center shrink-0 overflow-hidden bg-slate-50 relative group-hover:scale-105 transition-transform duration-300">
                          {agentInfo.imageUrl ? (
                            <img src={agentInfo.imageUrl} className="w-full h-full object-cover" alt="Agent" />
                          ) : (
                            <div className="w-full h-full bg-indigo-950 text-white flex items-center justify-center font-bold">
                              <Zap size={16} />
                            </div>
                          )}
                        </div>

                        {/* Middle Info */}
                        <div className="flex-1 min-w-0 space-y-3">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-[9px] font-black text-slate-400 tracking-wider uppercase">#OP-{task.id.slice(-4).toUpperCase()}</span>
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-200" />
                            <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">{agentInfo.name || task.agentId}</span>
                          </div>

                          <div className="space-y-1">
                            <h4 className="font-bold text-slate-900 text-sm leading-snug group-hover:text-indigo-600 transition-colors">{task.title}</h4>
                            {task.description && (
                              <p className="text-slate-500 text-xs leading-relaxed font-medium line-clamp-2">{task.description}</p>
                            )}
                          </div>

                          {/* Metadata / Token & Target Details */}
                          <div className="flex flex-wrap items-center gap-3 pt-2">
                            {task.metadata?.targetName && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50 border border-indigo-100 text-[10px] font-black text-indigo-700 uppercase tracking-widest">
                                <Zap size={11} className="text-indigo-500 fill-indigo-100" />
                                Channel: {task.metadata.targetName}
                              </span>
                            )}
                            
                            {/* Dynamic Task State Badges */}
                            {task.status === 'completed' && (() => {
                              const isPostTask =
                                taskPost !== undefined ||
                                task.metadata?.has_posts === true ||
                                ((task.agentId?.toLowerCase().includes('manager') || task.agentId?.toLowerCase().includes('publisher')) &&
                                 !task.agentId?.toLowerCase().includes('strategic') &&
                                 !task.agentId?.toLowerCase().includes('campaign')) ||
                                (!!task.metadata?.targetName && 
                                 !(task.agentId?.toLowerCase().includes('creator') || task.agentId?.toLowerCase().includes('generator') || task.agentId?.toLowerCase() === 'pictor'));
                              const assetBadge = getTaskAssetBadge(task);

                              if (isPostTask) {
                                if (taskPost) {
                                  if (taskPost.status === 'completed') {
                                    return (
                                      <div className="inline-flex items-center gap-2">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[10px] font-black text-emerald-700 uppercase tracking-widest shadow-sm">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                          Published
                                        </span>
                                        <a
                                          href={taskPost.livePostUrl || "#"}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 uppercase tracking-widest transition-all hover:underline"
                                        >
                                          View Post ↗
                                        </a>
                                      </div>
                                    );
                                  } else {
                                    const reviewUrl = `/review/${taskPost.agentId}?postId=${taskPost.id}`;
                                    return (
                                      <div className="inline-flex items-center gap-2">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-[10px] font-black text-sky-700 uppercase tracking-widest shadow-sm">
                                          <Clock size={11} className="text-sky-500" />
                                          Scheduled
                                        </span>
                                        <a
                                          href={reviewUrl}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            window.location.href = reviewUrl;
                                          }}
                                          className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 uppercase tracking-widest transition-all hover:underline"
                                        >
                                          Review ↗
                                        </a>
                                      </div>
                                    );
                                  }
                                } else {
                                  return (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-[10px] font-black text-rose-700 uppercase tracking-widest shadow-sm">
                                      <AlertCircle size={11} className="text-rose-500" />
                                      Post Deleted
                                    </span>
                                  );
                                }
                              } else if (assetBadge) {
                                const AssetIcon = assetBadge.icon;
                                return (
                                  <div className="inline-flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[10px] font-black text-amber-700 uppercase tracking-widest shadow-sm">
                                      <AssetIcon size={11} className="text-amber-500" />
                                      {assetBadge.label}
                                    </span>
                                    <a
                                      href={assetBadge.linkUrl}
                                      target={assetBadge.isExternal ? "_blank" : undefined}
                                      rel={assetBadge.isExternal ? "noopener noreferrer" : undefined}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!assetBadge.isExternal) {
                                          window.location.href = assetBadge.linkUrl;
                                        }
                                      }}
                                      className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 uppercase tracking-widest transition-all hover:underline"
                                    >
                                      {assetBadge.linkText}
                                    </a>
                                  </div>
                                );
                              }
                              return null;
                            })()}
                          </div>
                        </div>

                        {/* Right Status Badge */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border ${sConf.bg}`}>
                            <StatusIcon size={12} strokeWidth={2.5} />
                            {sConf.text}
                          </span>

                          {task.startTime && (
                            <span className="text-[9px] font-bold text-slate-400">
                              {new Date(task.startTime.seconds ? task.startTime.seconds * 1000 : task.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}

                          {task.tokenUsage && (
                            <span 
                              className="text-[9px] font-medium text-slate-400 font-mono tracking-tight text-right cursor-help mt-0.5"
                              title={`Prompt: ${task.tokenUsage.prompt_tokens?.toLocaleString() || 0} | Completion: ${task.tokenUsage.completion_tokens?.toLocaleString() || 0}`}
                            >
                              {task.tokenUsage.total_tokens?.toLocaleString() || task.tokenUsage.total_tokens || 0} tokens
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {activeTab === 'logs' && (
          <div className="flex flex-col h-[500px] bg-slate-900 overflow-hidden border border-slate-800 shadow-2xl max-w-4xl mx-auto w-full">
            <div className="px-4 py-2 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Terminal size={12} className="text-emerald-400" /> Execution Stream
              </span>
              <button
                onClick={handleCopyLogs}
                disabled={logs.length === 0}
                className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded transition-colors disabled:opacity-50 flex items-center gap-1 text-[10px] font-bold"
                title="Copy Logs"
              >
                {copying ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                {copying ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 font-mono text-xs text-emerald-400 space-y-1 bg-slate-900">
              {logs.length === 0 ? (
                <div className="text-slate-600 italic">Waiting for deployment output...</div>
              ) : (
                logs.map((log, index) => (
                  <div key={log.id || index} className="leading-relaxed whitespace-pre-wrap break-all">
                    <span className="text-slate-600 mr-2">[{new Date(log.timestamp?.seconds ? log.timestamp.seconds * 1000 : Date.now()).toLocaleTimeString()}]</span>
                    <span className={log.type === 'stderr' ? 'text-rose-400' : 'text-emerald-300'}>
                      {log.content}
                    </span>
                  </div>
                ))
              )}
              <div ref={logsEndRef} />
            </div>
          </div>
        )}
      </div>

      {/* Task Detail Modal */}
      {selectedTask && (
        <TaskDetailsModal
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          agents={agents}
        />
      )}
    </div>
  );
}
