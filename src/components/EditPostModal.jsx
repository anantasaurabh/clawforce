import React, { useState, useEffect } from 'react';
import { X, Send, Loader2, Calendar, Image as ImageIcon, Type, FolderOpen } from 'lucide-react';
import MediaPickerModal from './MediaPickerModal';

const toLocalISOString = (dateOrStr) => {
  if (!dateOrStr) return '';
  const date = new Date(dateOrStr);
  if (isNaN(date.getTime())) return '';
  const tzOffset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);
};

const toUTCISOString = (localISOStr) => {
  if (!localISOStr) return '';
  const date = new Date(localISOStr);
  if (isNaN(date.getTime())) return '';
  return date.toISOString();
};

export default function EditPostModal({ isOpen, onClose, onSave, post }) {
  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [loading, setLoading] = useState(false);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);

  useEffect(() => {
    if (post) {
      setContent(post.content || '');
      setMediaUrl(post.mediaUrl || '');
      setScheduledAt(toLocalISOString(post.scheduledAt));
    }
  }, [post]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave(post.id, { content, mediaUrl, scheduledAt: toUTCISOString(scheduledAt) });
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 animate-in fade-in duration-300">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-md" onClick={onClose}></div>
      <div className="bg-white max-w-2xl w-full rounded-[2.5rem] shadow-2xl relative overflow-hidden animate-in zoom-in-95 duration-300 border border-white/20">
        <div className="p-10 space-y-8">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">Edit Post Draft</h2>
              <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mt-1">Refine communication parameters</p>
            </div>
            <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl transition-all">
              <X size={24} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">
                <Type size={14} /> Post Content
              </label>
              <textarea 
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                className="w-full p-6 rounded-[2rem] bg-slate-50 border border-slate-100 focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary focus:bg-white focus:outline-none text-sm font-medium text-slate-700 min-h-[180px] transition-all resize-none"
                placeholder="What would you like the agent to say?"
              ></textarea>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="flex justify-between items-center ml-1">
                  <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400">
                    <ImageIcon size={14} /> Media URL
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsMediaPickerOpen(true)}
                    className="text-[10px] font-black text-brand-primary hover:text-emerald-700 uppercase tracking-widest transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <FolderOpen size={12} /> Select from Library
                  </button>
                </div>
                <div className="relative">
                  <input 
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    className="w-full pl-6 pr-14 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary focus:bg-white focus:outline-none text-xs font-bold transition-all text-ellipsis overflow-hidden"
                    placeholder="https://..."
                  />
                  {mediaUrl && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg overflow-hidden border border-slate-200/60 bg-white flex items-center justify-center pointer-events-none">
                      <img 
                        src={mediaUrl} 
                        alt="Preview" 
                        className="w-full h-full object-cover" 
                        onError={(e) => { e.target.style.display = 'none'; }}
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">
                  <Calendar size={14} /> Schedule Publication
                </label>
                <input 
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full px-6 py-4 rounded-2xl bg-slate-50 border border-slate-100 focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary focus:bg-white focus:outline-none text-xs font-bold transition-all"
                />
              </div>
            </div>

            <div className="flex gap-4 pt-4">
              <button 
                type="submit"
                disabled={loading}
                className="flex-1 bg-brand-primary text-white py-5 rounded-2xl font-black text-xs uppercase tracking-[0.2em] hover:bg-emerald-700 transition-all shadow-xl shadow-brand-primary/20 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loading ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                Update Channel Data
              </button>
            </div>
          </form>
        </div>
      </div>

      <MediaPickerModal 
        isOpen={isMediaPickerOpen}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={(url) => setMediaUrl(url)}
      />
    </div>
  );
}
