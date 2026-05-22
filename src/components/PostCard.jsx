import React, { useState } from 'react';
import {
  Calendar,
  Trash2,
  Check,
  RotateCcw,
  RefreshCw,
  Edit3,
  Terminal,
  Copy,
  ExternalLink,
  AlertCircle,
  MoreVertical,
  Bot
} from 'lucide-react';

export default function PostCard({
  post,
  onApprove,
  onDelete,
  onEdit,
  onMoveToPending
}) {
  const [showRaw, setShowRaw] = useState(false);

  const statusConfigs = {
    pending: { color: 'bg-amber-50 text-amber-600 border-amber-100', icon: RotateCcw },
    approved: { color: 'bg-emerald-50 text-emerald-600 border-emerald-100', icon: Check },
    rejected: { color: 'bg-red-50 text-red-600 border-red-100', icon: Trash2 },
    failed: { color: 'bg-rose-50 text-rose-600 border-rose-100', icon: AlertCircle },
    completed: { color: 'bg-slate-50 text-slate-600 border-slate-100', icon: Check }
  };

  const config = statusConfigs[post.status] || { color: 'bg-slate-50 text-slate-400 border-slate-100', icon: MoreVertical };

  const formattedDate = post.scheduledAt
    ? new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    }).format(new Date(post.scheduledAt))
    : 'Not Scheduled';

  const copyRaw = () => {
    navigator.clipboard.writeText(JSON.stringify(post, null, 2));
  };

  return (
    <div className="bg-white rounded-md border border-slate-200 hover:shadow-2xl hover:border-brand-primary/20 transition-all duration-500 group relative overflow-hidden animate-in fade-in zoom-in-95 duration-300 max-w-[680px]">
      {/* Post Header */}
      <div className="p-8 pb-4 flex items-start justify-between">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-full bg-slate-50 text-slate-400 flex items-center justify-center shadow-sm overflow-hidden border border-slate-100 transition-all duration-500 group-hover:scale-105 group-hover:shadow-xl group-hover:border-brand-primary/20 group-hover:-translate-y-1">
            {post.targetPic ? (
              <img src={post.targetPic} className="w-full h-full object-cover" alt="target" />
            ) : (
              <div className="w-full h-full bg-slate-50 flex items-center justify-center text-slate-300">
                <Bot size={24} />
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-black text-slate-900 tracking-tight">{post.targetName || 'Social Agent'}</h3>
              <span className="w-1 h-1 rounded-full bg-slate-300"></span>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{post.status === 'pending' ? 'Draft' : post.status}</span>
            </div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-0.5 flex items-center gap-1.5">
              <Calendar size={10} className="text-slate-300" />
              {formattedDate}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {post.status !== 'completed' && post.status === 'approved' && (
            <button
              onClick={() => onMoveToPending(post.id)}
              className="px-4 py-2 border border-amber-200 text-amber-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-amber-600 hover:text-white transition-all flex items-center gap-1.5 shadow-sm"
            >
              <RotateCcw size={12} /> Move to Draft
            </button>
          )}

          {post.status === 'pending' && (
            <button
              onClick={() => onApprove(post.id)}
              className="px-4 py-2 border border-brand-primary text-brand-primary rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-primary hover:text-white transition-all flex items-center gap-1.5 shadow-sm"
            >
              <Check size={12} /> Approve Post
            </button>
          )}

          {(post.status === 'failed' || post.status === 'rejected') && (
            <button
              onClick={() => onApprove(post.id)}
              className="px-4 py-2 border border-rose-200 text-rose-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-rose-600 hover:text-white transition-all flex items-center gap-1.5 shadow-sm"
            >
              <RefreshCw size={12} /> Retry
            </button>
          )}

          <div className="flex items-center ml-2 pl-2 border-l border-slate-100 gap-0.5">
            <button
              onClick={() => setShowRaw(!showRaw)}
              className={`p-2.5 rounded-xl transition-all ${showRaw ? 'bg-slate-900 text-white shadow-md' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
              title="Protocol View"
            >
              <Terminal size={18} />
            </button>
            <button
              onClick={() => onEdit(post)}
              className="p-2.5 text-slate-400 hover:text-brand-primary hover:bg-emerald-50 rounded-xl transition-all"
              title="Edit Content"
            >
              <Edit3 size={18} />
            </button>
            <button
              onClick={() => onDelete(post.id)}
              className="p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
              title="Discard Post"
            >
              <Trash2 size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Protocol Console */}
      {showRaw && (
        <div className="mx-8 mb-4 p-6 bg-slate-900 rounded-xl overflow-hidden animate-in slide-in-from-top-2 duration-300 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Protocol Metadata Trace</span>
            <button
              onClick={copyRaw}
              className="text-[10px] font-black text-slate-400 hover:text-white uppercase tracking-widest flex items-center gap-1.5 bg-white/5 px-3 py-1.5 rounded-lg transition-colors"
            >
              <Copy size={12} /> Copy JSON
            </button>
          </div>
          <pre className="text-[11px] text-emerald-400 font-mono overflow-x-auto custom-scrollbar leading-relaxed">
            {JSON.stringify(post, null, 2)}
          </pre>
        </div>
      )}

      <div className="px-8 py-4 max-w-[680px]">
        <p className="text-slate-700 text-[15px] leading-relaxed font-medium whitespace-pre-wrap">
          {post.content?.split(/(#\w+)/g).map((part, i) => (
            part.startsWith('#') ? (
              <span key={i} className="text-blue-600 font-bold">{part}</span>
            ) : part
          ))}
        </p>
      </div>

      {/* Post Media */}
      {post.mediaUrl && (
        <div className="pb-8">
          <div className="relative border-y border-slate-100 aspect-video bg-slate-50 group-hover:border-slate-200 transition-all shadow-inner overflow-hidden">
            <img
              src={post.mediaUrl}
              className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-700"
              alt="post media"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
          </div>
        </div>
      )}

      {/* Error Trace */}
      {post.lastError && (
        <div className="mx-8 mb-8 px-5 py-4 bg-rose-50 border border-rose-100 rounded-2xl flex items-start gap-3 animate-in fade-in duration-300">
          <AlertCircle className="text-rose-500 shrink-0 mt-0.5" size={16} />
          <div className="space-y-1">
            <p className="text-[10px] font-black text-rose-600 uppercase tracking-widest">Deployment Failure Trace</p>
            <p className="text-xs font-medium text-rose-500 leading-relaxed">{post.lastError}</p>
          </div>
        </div>
      )}

      {/* Footer Info (ID) */}
      <div className="px-8 py-4 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between">
        <span className="text-[9px] font-black text-slate-300 uppercase tracking-[0.2em]">
          Protocol Trace ID: <span className="text-slate-400 select-all">{post.id}</span>
        </span>
        {post.externalLink && (
          <a
            href={post.externalLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[9px] font-black text-brand-primary uppercase tracking-widest hover:underline flex items-center gap-1"
          >
            View Live <ExternalLink size={10} />
          </a>
        )}
      </div>
    </div>
  );
}
