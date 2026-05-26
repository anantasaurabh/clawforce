import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Zap,
  CheckCircle2,
  Activity,
  Clock,
  AlertCircle,
  StopCircle,
  RotateCcw,
  Trash2,
  Loader2,
  Terminal,
  MessageSquare,
  Send,
  Copy,
  Check,
  Info
} from 'lucide-react';
import { collection, query, orderBy, doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { COLLECTIONS } from '../constants/dbPaths';
import { taskService } from '../services/firestore';
import { useAuth } from '../contexts/AuthContext';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export default function TaskDetailsModal({ task: initialTask, onClose, agents }) {
  const [task, setTask] = useState(initialTask);
  const { currentUser, userProfile } = useAuth();
  const [detailTab, setDetailTab] = useState('comments');
  const [realTimeLogs, setRealTimeLogs] = useState([]);
  const [realTimeComments, setRealTimeComments] = useState([]);
  const [messageInput, setMessageInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [copying, setCopying] = useState(false);

  const logsEndRef = useRef(null);
  const commentsEndRef = useRef(null);

  const isSilent = task.isSilent || task.metadata?.isSilent || false;
  const collectionName = isSilent ? COLLECTIONS.SILENT_TASKS : COLLECTIONS.TASKS;

  // Keep task in sync in real-time
  useEffect(() => {
    if (!task?.id) return;
    const taskRef = doc(db, collectionName, task.id);
    const unsubscribe = onSnapshot(taskRef, (snapshot) => {
      if (snapshot.exists()) {
        setTask({ id: snapshot.id, ...snapshot.data() });
        setActionLoading(false);
      }
    });
    return () => unsubscribe();
  }, [task?.id, collectionName]);

  // Live Sub-collections Listener (Logs & Comments for Selected Task)
  useEffect(() => {
    if (!task?.id) return;

    // Listen to Logs
    const logsRef = collection(db, collectionName, task.id, 'logs');
    const logsQuery = query(logsRef, orderBy('timestamp', 'asc'));
    const unsubscribeLogs = onSnapshot(logsQuery, (snapshot) => {
      setRealTimeLogs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    // Listen to Comments
    const commentsRef = collection(db, collectionName, task.id, 'comments');
    const commentsQuery = query(commentsRef, orderBy('timestamp', 'asc'));
    const unsubscribeComments = onSnapshot(commentsQuery, (snapshot) => {
      setRealTimeComments(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    return () => {
      unsubscribeLogs();
      unsubscribeComments();
    };
  }, [task?.id, collectionName]);

  // Auto-scroll Effects
  useEffect(() => {
    if (detailTab === 'logs' && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [realTimeLogs, detailTab]);

  useEffect(() => {
    if (detailTab === 'comments' && commentsEndRef.current) {
      commentsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [realTimeComments, detailTab]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!messageInput.trim() || isSendingMessage) return;

    try {
      setIsSendingMessage(true);
      const isSilent = task.isSilent || task.metadata?.isSilent || false;
      await taskService.addComment(
        task.id,
        'user',
        messageInput,
        userProfile?.name || currentUser?.displayName || currentUser?.email,
        isSilent
      );

      // Automatically transition to enqueued if the task was failed, cancelled, or waiting
      if (task.status === 'failed' || task.status === 'cancelled' || task.status === 'waiting') {
        const updateData = {
          status: 'enqueued',
          startTime: null,
          endTime: null,
          progress: 0
        };
        if (task.status === 'waiting') {
          updateData.userReply = messageInput;
        }
        await taskService.updateTask(task.id, updateData);
      }

      setMessageInput('');
    } catch (err) {
      console.error('Error sending message:', err);
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleRetryTask = async () => {
    if (actionLoading) return;
    try {
      setActionLoading(true);
      await taskService.updateTask(task.id, {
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
    if (actionLoading) return;
    try {
      setActionLoading(true);
      await taskService.updateTask(task.id, {
        status: 'cancelled',
        endTime: serverTimestamp()
      });
    } catch (err) {
      console.error('Error cancelling task:', err);
      setActionLoading(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!window.confirm('Are you sure you want to delete this task? All logs and communications will be lost.')) return;

    try {
      onClose();
      await taskService.deleteTask(task.id);
    } catch (err) {
      console.error('Error deleting task:', err);
    }
  };

  const handleCopyLogs = () => {
    if (!realTimeLogs.length) return;

    const logText = realTimeLogs.map(log => {
      const timestamp = log.timestamp?.toDate ? `[${log.timestamp.toDate().toLocaleTimeString([], { hour12: false })}] ` : '';
      return `${timestamp}${log.content}`;
    }).join('\n');

    navigator.clipboard.writeText(logText).then(() => {
      setCopying(true);
      setTimeout(() => setCopying(false), 2000);
    });
  };

  function renderContentWithLinks(content) {
    if (!content) return null;
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = content.split(urlRegex);
    return parts.map((part, i) => {
      if (part.match(urlRegex)) {
        return (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-primary hover:underline underline-offset-4 font-bold break-all"
          >
            {part}
          </a>
        );
      }
      return part;
    });
  }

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
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/10 animate-pulse">
            <Clock size={12} strokeWidth={2.5} />
            In Progress
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10">
            <AlertCircle size={12} strokeWidth={2.5} />
            Failed
          </span>
        );
      case 'waiting':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10">
            <Info size={12} strokeWidth={2.5} />
            Waiting Input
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
            <Clock size={12} strokeWidth={2.5} />
            Enqueued
          </span>
        );
    }
  };

  const agentName = agents?.[task.agentId]?.name || task.agentId;
  const agentImageUrl = agents?.[task.agentId]?.imageUrl;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" onClick={onClose} />

      <div className="bg-white w-[95vw] max-w-7xl h-[90vh] rounded-2xl shadow-2xl relative overflow-hidden animate-in fade-in zoom-in-95 duration-300 flex">
        {/* Left Panel: Task Info */}
        <div className="w-[450px] border-r border-slate-100 p-10 overflow-y-auto custom-scrollbar flex flex-col shrink-0">
          <div className="flex items-center justify-between mb-6">
            <span className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em]">#OP-{task.id.slice(-4).toUpperCase()}</span>
            {getStatusBadge(task.status)}
          </div>

          <h2 className="text-3xl font-black text-slate-900 leading-tight mb-8 break-words">
            {task.title}
          </h2>

          <div className="grid grid-cols-2 gap-6 mb-10">
            <div className="space-y-1">
              <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Assigned Agent</span>
              <div className="flex items-center gap-2">
                {agentImageUrl ? (
                  <div className="w-7 h-7 rounded-full overflow-hidden border border-slate-200">
                    <img src={agentImageUrl} alt="" className="w-full h-full object-cover" />
                  </div>
                ) : (
                  <div className="w-7 h-7 rounded-full bg-emerald-800 flex items-center justify-center text-white shrink-0">
                    <Zap size={12} />
                  </div>
                )}
                <span className="text-xs font-bold text-slate-700 truncate">{agentName}</span>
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
                {task.startTime?.toDate ? task.startTime.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Unknown'}
              </span>
            </div>
            <div className="space-y-1">
              <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Elapsed Time</span>
              <span className="text-xs font-bold text-slate-700">04h 12m 45s</span>
            </div>
            <div className="space-y-1 col-span-2">
              <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">LLM Token Usage</span>
              {task.tokenUsage ? (
                <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 flex items-center justify-between text-xs font-bold">
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black text-slate-400 uppercase">Total Tokens</span>
                    <span className="text-slate-800 text-sm font-black">{task.tokenUsage.total_tokens?.toLocaleString() || task.tokenUsage.total_tokens || 0}</span>
                  </div>
                  <div className="h-6 w-px bg-slate-200" />
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black text-slate-400 uppercase">Prompt</span>
                    <span className="text-slate-600">{task.tokenUsage.prompt_tokens?.toLocaleString() || task.tokenUsage.prompt_tokens || 0}</span>
                  </div>
                  <div className="h-6 w-px bg-slate-200" />
                  <div className="flex flex-col">
                    <span className="text-[9px] font-black text-slate-400 uppercase">Completion</span>
                    <span className="text-slate-600">{task.tokenUsage.completion_tokens?.toLocaleString() || task.tokenUsage.completion_tokens || 0}</span>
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
              {task.description || 'No detailed instructions provided for this task.'}
            </p>
          </div>

          <div className="space-y-3 mt-8">
            {task.status === 'in-progress' || task.status === 'enqueued' ? (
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
                {task.status === 'completed' ? 'Restart Task' : 'Retry Task'}
              </button>
            )}

            {task.status === 'cancelled' ? (
              <button
                onClick={handleDeleteTask}
                className="w-full py-4 bg-white border-2 border-red-100 text-red-500 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-red-50 hover:border-red-200 transition-all flex items-center justify-center gap-3 group"
              >
                <Trash2 size={16} className="group-hover:shake transition-transform" />
                Delete Task
              </button>
            ) : (
              (['completed', 'failed'].includes(task.status)) && (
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
            <button onClick={onClose} className="p-3 bg-white rounded-xl text-slate-400 hover:text-slate-900 shadow-sm transition-all mb-6">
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
                            {comment.role === 'user' ? (comment.authorName || 'Operator') : agentName}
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
                          <p className="text-sm font-medium leading-relaxed whitespace-pre-wrap">
                            {renderContentWithLinks(comment.content)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <div ref={commentsEndRef} />
              </div>
            ) : (
              <div className="bg-slate-900 rounded-xl p-8 font-mono text-[11px] leading-relaxed text-emerald-500/80 h-full overflow-y-auto custom-scrollbar border border-slate-800 relative group/logs">
                {realTimeLogs.length > 0 && (
                  <button
                    onClick={handleCopyLogs}
                    className="absolute top-4 right-4 p-2 bg-slate-800/50 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-all opacity-0 group-hover/logs:opacity-100 flex items-center gap-2 border border-slate-700/50"
                    title="Copy Logs"
                  >
                    {copying ? (
                      <>
                        <Check size={14} className="text-emerald-400" />
                        <span className="text-[9px] font-black uppercase tracking-widest text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy size={14} />
                        <span className="text-[9px] font-black uppercase tracking-widest">Copy Logs</span>
                      </>
                    )}
                  </button>
                )}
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
                  <div ref={logsEndRef} />
                </div>
              </div>
            )}
          </div>

          {/* Chat Input */}
          {detailTab === 'comments' && (
            <div className="p-8 pt-0">
              <form onSubmit={handleSendMessage} className="relative group flex items-end">
                <textarea
                  placeholder="Type a message or command..."
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  disabled={isSendingMessage}
                  rows={1}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  className="w-full bg-white border border-slate-200 rounded-2xl py-4 pl-6 pr-16 shadow-sm focus:outline-none focus:ring-4 focus:ring-emerald-800/5 focus:border-emerald-800 transition-all font-medium text-sm resize-none min-h-[52px] max-h-32 custom-scrollbar"
                />
                <button
                  type="submit"
                  disabled={isSendingMessage || !messageInput.trim()}
                  className="absolute right-3 bottom-2.5 w-10 h-10 bg-emerald-800 text-white rounded-full flex items-center justify-center shadow-lg shadow-emerald-800/20 hover:scale-[1.05] transition-all disabled:opacity-50 disabled:hover:scale-100"
                >
                  {isSendingMessage ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
