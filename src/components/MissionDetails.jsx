import React, { useState, useEffect, useRef } from 'react';
import { X, Check, FileText, Activity, List, Play, Terminal, Copy, Trash2, CheckCircle2, Clock, AlertCircle, Zap, MessageSquare, Send, RotateCcw, StopCircle, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { collection, onSnapshot, query, orderBy, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { COLLECTIONS } from '../constants/dbPaths';
import { missionService, taskService } from '../services/firestore';
import { useAuth } from '../contexts/AuthContext';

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
  const [detailTab, setDetailTab] = useState('comments');
  const [realTimeLogs, setRealTimeLogs] = useState([]);
  const [realTimeComments, setRealTimeComments] = useState([]);
  const [messageInput, setMessageInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Refs for selected task modal auto-scroll
  const selectedLogsEndRef = useRef(null);
  const selectedCommentsEndRef = useRef(null);

  // Auto-scroll Effects for Selected Task Modal
  useEffect(() => {
    if (detailTab === 'logs' && selectedLogsEndRef.current) {
      selectedLogsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [realTimeLogs, detailTab]);

  useEffect(() => {
    if (detailTab === 'comments' && selectedCommentsEndRef.current) {
      selectedCommentsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [realTimeComments, detailTab]);

  // Live Sub-collections Listener (Logs & Comments for Selected Task)
  useEffect(() => {
    if (!selectedTask?.id) return;

    // Listen to Logs
    const taskLogsRef = collection(db, COLLECTIONS.TASKS, selectedTask.id, 'logs');
    const logsQuery = query(taskLogsRef, orderBy('timestamp', 'asc'));
    const unsubscribeLogs = onSnapshot(logsQuery, (snapshot) => {
      setRealTimeLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => {
      console.error("Error subscribing to task logs:", error);
    });

    // Listen to Comments
    const commentsRef = collection(db, COLLECTIONS.TASKS, selectedTask.id, 'comments');
    const commentsQuery = query(commentsRef, orderBy('timestamp', 'asc'));
    const unsubscribeComments = onSnapshot(commentsQuery, (snapshot) => {
      setRealTimeComments(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => {
      console.error("Error subscribing to task comments:", error);
    });

    return () => {
      unsubscribeLogs();
      unsubscribeComments();
    };
  }, [selectedTask?.id]);

  // Sync selectedTask with tasks list to reflect status changes in modal
  useEffect(() => {
    if (selectedTask) {
      const updatedTask = tasks.find(t => t.id === selectedTask.id);
      if (updatedTask && JSON.stringify(updatedTask) !== JSON.stringify(selectedTask)) {
        setSelectedTask(updatedTask);
        // Reset action loading if the status has changed as expected
        setActionLoading(false);
      }
    }
  }, [tasks, selectedTask]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!messageInput.trim() || isSendingMessage || !selectedTask) return;

    try {
      setIsSendingMessage(true);
      await taskService.addComment(
        selectedTask.id,
        'user',
        messageInput,
        currentUser?.displayName || currentUser?.email
      );

      // Automatically transition to enqueued if the task was failed or cancelled
      const upToDateTask = tasks.find(t => t.id === selectedTask.id) || selectedTask;
      if (upToDateTask.status === 'failed' || upToDateTask.status === 'cancelled') {
        await taskService.updateTask(selectedTask.id, {
          status: 'enqueued',
          startTime: null,
          endTime: null,
          progress: 0
        });
        setSelectedTask(prev => ({
          ...prev,
          status: 'enqueued',
          startTime: null,
          endTime: null,
          progress: 0
        }));
      }

      setMessageInput('');
    } catch (err) {
      console.error('Error sending message:', err);
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleRetryTask = async () => {
    if (!selectedTask || actionLoading) return;
    try {
      setActionLoading(true);
      await taskService.updateTask(selectedTask.id, {
        status: 'enqueued',
        startTime: null,
        endTime: null,
        progress: 0
      });
    } catch (err) {
      console.error('Error retrying task:', err);
      setActionLoading(false);
    }
  };

  const handleCancelTask = async () => {
    if (!selectedTask || actionLoading) return;
    try {
      setActionLoading(true);
      await taskService.updateTask(selectedTask.id, {
        status: 'cancelled',
        endTime: serverTimestamp()
      });
    } catch (err) {
      console.error('Error cancelling task:', err);
      setActionLoading(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!selectedTask) return;
    if (!window.confirm('Are you sure you want to delete this task? All logs and communications will be lost.')) return;

    try {
      const idToDelete = selectedTask.id;
      setSelectedTask(null);
      await taskService.deleteTask(idToDelete);
    } catch (err) {
      console.error('Error deleting task:', err);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/10">
            <CheckCircle2 size={12} strokeWidth={2.5} />
            Completed
          </span>
        );
      case 'in-progress':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10 animate-pulse">
            <Activity size={12} strokeWidth={2.5} />
            In Progress
          </span>
        );
      case 'enqueued':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/10">
            <Clock size={12} strokeWidth={2.5} />
            Enqueued
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10">
            <AlertCircle size={12} strokeWidth={2.5} />
            Failed
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-400/10">
            <X size={12} strokeWidth={2.5} />
            Cancelled
          </span>
        );
      case 'enqueued':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-50 text-slate-400 ring-1 ring-inset ring-slate-600/10">
            {status === 'enqueued' && <Clock size={12} strokeWidth={2.5} />}
            {status}
          </span>
        );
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
      case 'Completed': return 'text-green-500 bg-green-50 border border-green-200';
      case 'Rejected': return 'text-red-500 bg-red-50 border border-red-200';
      case 'Failed': return 'text-rose-500 bg-rose-50 border border-rose-200';
      default: return 'text-slate-500 bg-slate-50 border border-slate-200';
    }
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
      <div className="p-6 border-b border-slate-100 flex items-start justify-between bg-slate-50">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <h2 className="font-bold text-xl text-slate-900">{mission.title}</h2>
            <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${getStatusColor(mission.status)}`}>
              {mission.status === 'Planning' ? 'Planning (Plan Mode)' :
               mission.status === 'Assigning' ? 'Assigning (Task Mode)' :
               mission.status}
            </span>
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
          <div className="flex items-center gap-4 text-xs font-medium text-slate-500">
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
      <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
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

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {isEditingPlan ? (
                <div className="bg-slate-50/50 border-b border-slate-200/60 flex items-center px-6 py-3 justify-between">
                  <span className="text-xs text-slate-500 font-bold uppercase tracking-wider">Strategic Plan Editor (Markdown Support)</span>
                </div>
              ) : null}
              <div className={`p-8 prose prose-slate max-w-none prose-headings:font-bold prose-h1:text-2xl prose-a:text-brand-primary ${isEditingPlan ? 'p-0' : ''}`}>
                {isEditingPlan ? (
                  <textarea
                    value={planContent}
                    onChange={(e) => setPlanContent(e.target.value)}
                    placeholder="Write your strategic plan in markdown..."
                    className="w-full min-h-[450px] p-6 focus:outline-none font-mono text-sm leading-relaxed border-0 bg-slate-50/20 text-slate-800 resize-y"
                    style={{ fontFamily: "Menlo, Monaco, Consolas, 'Courier New', monospace" }}
                  />
                ) : mission.plan_doc ? (
                  <ReactMarkdown>{mission.plan_doc}</ReactMarkdown>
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
          <div className="max-w-4xl mx-auto w-full py-4">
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
              <div className="relative pl-6 border-l-2 border-slate-200 space-y-8 py-2">
                {tasks.map((task, idx) => {
                  const agentInfo = agents[task.agentId] || {};
                  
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
                      <span className={`absolute -left-[33px] top-4 w-4 h-4 rounded-full border-4 border-white shadow-sm transition-all duration-300 z-10 ${
                        status === 'completed' ? 'bg-emerald-500 scale-110 shadow-emerald-500/20' : 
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
                        <div className="w-12 h-12 rounded-xl border border-slate-100 flex items-center justify-center shrink-0 shadow-sm overflow-hidden bg-slate-50 relative group-hover:scale-105 transition-transform duration-300">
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
                            {task.tokenUsage ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[10px] font-black text-slate-600 uppercase tracking-widest">
                                <Activity size={11} className="text-slate-500" />
                                {task.tokenUsage.total_tokens?.toLocaleString() || task.tokenUsage.total_tokens || 0} LLM Tokens
                                <span className="text-slate-300">|</span>
                                <span className="text-slate-400 font-bold">P: {task.tokenUsage.prompt_tokens?.toLocaleString() || 0}</span>
                                <span className="text-slate-300">|</span>
                                <span className="text-slate-400 font-bold">C: {task.tokenUsage.completion_tokens?.toLocaleString() || 0}</span>
                              </span>
                            ) : (
                              status === 'completed' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                  No token usage recorded
                                </span>
                              )
                            )}
                          </div>
                        </div>

                        {/* Right Status Badge */}
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border ${sConf.bg}`}>
                            <StatusIcon size={12} strokeWidth={2.5} />
                            {sConf.text}
                          </span>
                          
                          {task.startTime && (
                            <span className="text-[9px] font-bold text-slate-400">
                              {new Date(task.startTime.seconds ? task.startTime.seconds * 1000 : task.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
          <div className="flex flex-col h-[500px] bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 shadow-2xl max-w-4xl mx-auto w-full">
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
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" onClick={() => setSelectedTask(null)} />

          <div className="bg-white w-[95vw] max-w-7xl h-[90vh] rounded-2xl shadow-2xl relative overflow-hidden animate-in fade-in zoom-in-95 duration-300 flex">
            {/* Left Panel: Task Info */}
            <div className="w-[450px] border-r border-slate-100 p-10 overflow-y-auto custom-scrollbar flex flex-col shrink-0">
              <div className="flex items-center justify-between mb-6">
                <span className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em]">#OP-{selectedTask.id.slice(-4).toUpperCase()}</span>
                {getStatusBadge(selectedTask.status)}
              </div>

              <h2 className="text-3xl font-black text-slate-900 leading-tight mb-8 break-words">
                {selectedTask.title}
              </h2>

              <div className="grid grid-cols-2 gap-6 mb-10">
                <div className="space-y-1">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Assigned Agent</span>
                  <div className="flex items-center gap-2">
                    {agents[selectedTask.agentId]?.imageUrl ? (
                      <div className="w-7 h-7 rounded-full overflow-hidden border border-slate-200">
                        <img src={agents[selectedTask.agentId].imageUrl} alt="" className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-emerald-800 flex items-center justify-center text-white shrink-0">
                        <Zap size={12} />
                      </div>
                    )}
                    <span className="text-xs font-bold text-slate-700 truncate">{agents[selectedTask.agentId]?.name || selectedTask.agentId}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Priority</span>
                  <div>
                    <span className="px-2 py-0.5 bg-red-50 text-red-600 rounded-full text-[9px] uppercase font-black tracking-wider">Critical</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Started</span>
                  <span className="text-xs font-bold text-slate-700">
                    {selectedTask.startTime?.toDate ? selectedTask.startTime.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Unknown'}
                  </span>
                </div>
                <div className="space-y-1">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Elapsed Time</span>
                  <span className="text-xs font-bold text-slate-700">04h 12m 45s</span>
                </div>
                <div className="space-y-1 col-span-2">
                  <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">LLM Token Usage</span>
                  {selectedTask.tokenUsage ? (
                    <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 flex items-center justify-between text-xs font-bold">
                      <div className="flex flex-col">
                        <span className="text-[9px] font-black text-slate-400 uppercase">Total Tokens</span>
                        <span className="text-slate-800 text-sm font-black">{selectedTask.tokenUsage.total_tokens?.toLocaleString() || selectedTask.tokenUsage.total_tokens || 0}</span>
                      </div>
                      <div className="h-6 w-px bg-slate-200" />
                      <div className="flex flex-col">
                        <span className="text-[9px] font-black text-slate-400 uppercase">Prompt</span>
                        <span className="text-slate-600">{selectedTask.tokenUsage.prompt_tokens?.toLocaleString() || selectedTask.tokenUsage.prompt_tokens || 0}</span>
                      </div>
                      <div className="h-6 w-px bg-slate-200" />
                      <div className="flex flex-col">
                        <span className="text-[9px] font-black text-slate-400 uppercase">Completion</span>
                        <span className="text-slate-600">{selectedTask.tokenUsage.completion_tokens?.toLocaleString() || selectedTask.tokenUsage.completion_tokens || 0}</span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-slate-400 italic">No LLM resources consumed yet.</span>
                  )}
                </div>
              </div>

              <div className="space-y-2 flex-1">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Task Description</span>
                <p className="text-slate-500 text-xs font-medium leading-relaxed">
                  {selectedTask.description || 'No detailed instructions provided for this task.'}
                </p>
              </div>

              <div className="space-y-3 mt-8">
                {selectedTask.status === 'in-progress' || selectedTask.status === 'enqueued' ? (
                  <button
                    onClick={handleCancelTask}
                    disabled={actionLoading}
                    className="w-full py-4 bg-white border-2 border-slate-900 text-slate-900 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-slate-900 hover:text-white transition-all flex items-center justify-center gap-3 group disabled:opacity-50"
                  >
                    {actionLoading ? <Loader2 size={16} className="animate-spin" /> : <StopCircle size={16} className="group-hover:scale-110 transition-transform" />}
                    Cancel Execution
                  </button>
                ) : (
                  <button
                    onClick={handleRetryTask}
                    disabled={actionLoading}
                    className="w-full py-4 bg-slate-900 text-white font-black text-xs uppercase tracking-widest rounded-xl hover:bg-slate-800 transition-all flex items-center justify-center gap-3 group shadow-xl shadow-slate-900/20 disabled:opacity-50"
                  >
                    {actionLoading ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} className="group-hover:rotate-180 transition-transform duration-500" />}
                    {selectedTask.status === 'completed' ? 'Restart Task' : 'Retry Task'}
                  </button>
                )}

                {selectedTask.status === 'cancelled' ? (
                  <button
                    onClick={handleDeleteTask}
                    className="w-full py-4 bg-white border-2 border-red-100 text-red-500 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-red-50 hover:border-red-200 transition-all flex items-center justify-center gap-3 group"
                  >
                    <Trash2 size={16} className="group-hover:shake transition-transform" />
                    Delete Task
                  </button>
                ) : (
                  (['completed', 'failed'].includes(selectedTask.status)) && (
                    <button
                      onClick={handleCancelTask}
                      className="w-full py-4 bg-white border-2 border-slate-900 text-slate-900 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-slate-900 hover:text-white transition-all flex items-center justify-center gap-3 group"
                    >
                      <StopCircle size={16} className="group-hover:scale-110 transition-transform" />
                      Cancel Task
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Right Panel: Communications & Logs */}
            <div className="flex-1 flex flex-col bg-slate-50/50">
              <header className="p-8 pb-0 flex items-center justify-between">
                <div className="flex gap-10">
                  <button
                    onClick={() => setDetailTab('comments')}
                    className={cn(
                      "pb-6 text-xs font-black uppercase tracking-widest transition-all border-b-2",
                      detailTab === 'comments' ? "text-slate-900 border-slate-900" : "text-slate-400 border-transparent hover:text-slate-600"
                    )}
                  >
                    <MessageSquare size={14} className="inline mr-2" />
                    Comments
                  </button>
                  <button
                    onClick={() => setDetailTab('logs')}
                    className={cn(
                      "pb-6 text-xs font-black uppercase tracking-widest transition-all border-b-2",
                      detailTab === 'logs' ? "text-slate-900 border-slate-900" : "text-slate-400 border-transparent hover:text-slate-600"
                    )}
                  >
                    <Activity size={14} className="inline mr-2" />
                    System Logs
                  </button>
                </div>
                <button onClick={() => setSelectedTask(null)} className="p-3 bg-white rounded-xl text-slate-400 hover:text-slate-900 shadow-sm transition-all mb-6">
                  <X size={20} />
                </button>
              </header>

              <div className="flex-1 p-8 overflow-y-auto custom-scrollbar">
                {detailTab === 'comments' ? (
                  <div className="space-y-8">
                    {realTimeComments.length === 0 ? (
                      <div className="py-20 text-center space-y-3">
                        <MessageSquare className="mx-auto text-slate-100" size={48} />
                        <p className="text-slate-400 text-xs font-black uppercase tracking-widest">No Protocol Messages</p>
                      </div>
                    ) : (
                      realTimeComments.map((comment) => (
                        <div key={comment.id} className={cn(
                          "flex gap-4 max-w-[90%]",
                          comment.role === 'user' ? "self-end flex-row-reverse ml-auto" : ""
                        )}>
                          <div className={cn(
                            "w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 mt-1",
                            comment.role === 'user' ? "bg-slate-900" : "bg-emerald-800"
                          )}>
                            {comment.role === 'user' ? <Activity size={16} /> : <Zap size={16} />}
                          </div>
                          <div className={cn(
                            "space-y-2 flex-1",
                            comment.role === 'user' ? "flex flex-col items-end" : ""
                          )}>
                            <div className="flex items-center gap-2 mx-1">
                              <span className="text-[9px] font-black text-slate-900 uppercase tracking-widest">
                                {comment.role === 'user' ? (comment.authorName || 'Operator') : (agents[selectedTask.agentId]?.name || selectedTask.agentId)}
                              </span>
                              <span className="text-[9px] font-medium text-slate-400">
                                {comment.timestamp?.toDate ? comment.timestamp.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                              </span>
                            </div>
                            <div className={cn(
                              "p-6 rounded-xl shadow-sm border",
                              comment.role === 'user'
                                ? "bg-slate-900 text-slate-200 border-slate-800 rounded-tr-none"
                                : "bg-white text-slate-600 border-slate-100 rounded-tl-none"
                            )}>
                              <p className="text-sm font-medium leading-relaxed">
                                {comment.content}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={selectedCommentsEndRef} />
                  </div>
                ) : (
                  <div className="bg-slate-900 rounded-xl p-8 font-mono text-[11px] leading-relaxed text-emerald-500/80 h-full overflow-y-auto custom-scrollbar border border-slate-800">
                    <div className="space-y-1">
                      {realTimeLogs.length === 0 ? (
                        <div className="py-20 text-center space-y-3 opacity-50">
                          <Terminal className="mx-auto" size={48} />
                          <p className="uppercase tracking-widest">Establishing Secure Telemetry...</p>
                        </div>
                      ) : (
                        realTimeLogs.map((log) => (
                          <div key={log.id} className="flex gap-4">
                            <span className="text-slate-500 shrink-0">
                              [{log.timestamp?.toDate ? log.timestamp.toDate().toLocaleTimeString([], { hour12: false }) : 'Syncing...'}]
                            </span>
                            <span className={cn(
                              "break-all",
                              log.type === 'stderr' ? "text-red-400" : "text-emerald-500/80"
                            )}>
                              {log.content}
                            </span>
                          </div>
                        ))
                      )}
                      <div ref={selectedLogsEndRef} />
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Input */}
              {detailTab === 'comments' && (
                <div className="p-8 pt-0">
                  <form onSubmit={handleSendMessage} className="relative group">
                    <input
                      type="text"
                      placeholder="Type a message or command..."
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      disabled={isSendingMessage}
                      className="w-full bg-white border border-slate-200 rounded-full py-5 pl-8 pr-20 shadow-sm focus:outline-none focus:ring-4 focus:ring-emerald-800/5 focus:border-emerald-800 transition-all font-medium text-sm"
                    />
                    <button
                      type="submit"
                      disabled={isSendingMessage || !messageInput.trim()}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-emerald-800 text-white rounded-full flex items-center justify-center shadow-lg shadow-emerald-800/20 hover:scale-[1.05] transition-all disabled:opacity-50 disabled:hover:scale-100"
                    >
                      {isSendingMessage ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
