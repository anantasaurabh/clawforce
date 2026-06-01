import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { configService } from '../services/firestore';
import * as mediaService from '../services/mediaService';
import {
  X, Search, Upload, FolderOpen, ImageIcon,
  Film, RefreshCw, AlertCircle, Check, Loader2
} from 'lucide-react';

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

const FOLDER_TABS = [
  { id: '', label: 'My Uploads' },
  { id: 'ai-generated', label: 'AI Generated' },
  { id: 'ref-images', label: 'Ref Images' }
];

export default function MediaPickerModal({ isOpen, onClose, onSelect }) {
  const { currentUser } = useAuth();
  const [token, setToken] = useState('');
  
  // States
  const [files, setFiles] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [currentFolder, setCurrentFolder] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  
  const fileInputRef = useRef(null);

  // Initialize: fetch token
  useEffect(() => {
    if (!currentUser?.uid || !isOpen) return;
    configService.initializeGlobalReviewToken(currentUser.uid).then(t => {
      setToken(t);
    });
  }, [currentUser?.uid, isOpen]);

  // Load files when folder or token updates
  const loadFiles = useCallback(async () => {
    if (!token || !currentUser?.uid) return;
    setIsLoading(true);
    try {
      const data = await mediaService.listFiles(currentUser.uid, token, currentFolder);
      // Filter out subdirectories for picker ease-of-use
      const fetchedFiles = (data.files || []).filter(f => !f.isDirectory);
      setFiles(fetchedFiles);
    } catch (err) {
      console.error('Failed to load picker files:', err);
      setFiles([]);
    } finally {
      setIsLoading(false);
    }
  }, [token, currentUser?.uid, currentFolder]);

  useEffect(() => {
    if (isOpen && token) {
      loadFiles();
    }
  }, [isOpen, token, loadFiles]);

  // Handle uploading media file
  const handleUpload = async (e) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    
    setIsUploading(true);
    setUploadError(null);
    const targetFile = fileList[0];

    try {
      const res = await mediaService.uploadFile(currentUser.uid, token, targetFile, currentFolder);
      // Reload file list
      await loadFiles();
      
      // Auto-select the newly uploaded file if we find it in the returned response
      if (res && res.mediaUrl) {
        setSelectedFile({
          url: res.mediaUrl,
          name: targetFile.name,
          path: res.mediaPath || `${currentFolder ? currentFolder + '/' : ''}${targetFile.name}`,
          size: targetFile.size,
          type: targetFile.type.startsWith('video') ? 'video' : 'image'
        });
      }
    } catch (err) {
      console.error('Upload failed from picker:', err);
      setUploadError(err.message || 'File upload failed');
    } finally {
      setIsUploading(false);
    }
  };

  // Filter files by search query
  const filteredFiles = files.filter(f =>
    !searchQuery || f.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleConfirmSelect = () => {
    if (selectedFile) {
      onSelect(selectedFile.url);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-300">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-slate-900/70 backdrop-blur-md" onClick={onClose}></div>
      
      {/* Modal Content */}
      <div className="bg-white max-w-4xl w-full h-[650px] rounded-[2.5rem] shadow-2xl relative overflow-hidden flex flex-col border border-white/20 animate-in zoom-in-95 duration-300">
        
        {/* Header */}
        <div className="p-8 border-b border-slate-100 flex items-center justify-between shrink-0 bg-gradient-to-r from-slate-50 to-white">
          <div>
            <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
              <FolderOpen className="text-brand-primary" size={22} />
              Select Visual Asset
            </h2>
            <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mt-1">
              Choose an image from the library or upload a new one
            </p>
          </div>
          <button 
            type="button" 
            onClick={onClose} 
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl transition-all"
          >
            <X size={22} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-8 py-3 border-b border-slate-100 bg-white flex flex-wrap items-center gap-4 justify-between shrink-0">
          
          {/* Folder Navigation Tabs */}
          <div className="flex items-center bg-slate-100/80 p-1 rounded-xl">
            {FOLDER_TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCurrentFolder(tab.id);
                  setSelectedFile(null);
                }}
                className={`px-4 py-2 text-xs font-black uppercase tracking-wider rounded-lg transition-all ${
                  currentFolder === tab.id
                    ? 'bg-white text-brand-primary shadow-sm'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 flex-1 justify-end min-w-[280px]">
            {/* Search */}
            <div className="relative flex-1 max-w-xs">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assets..."
                className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-100 rounded-xl focus:ring-4 focus:ring-brand-primary/10 focus:border-brand-primary focus:bg-white outline-none font-bold transition-all text-slate-700"
              />
            </div>

            {/* Quick Upload */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-1.5 px-4 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/60 text-xs font-black uppercase tracking-wider rounded-xl transition-all disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 className="animate-spin text-brand-primary" size={14} />
              ) : (
                <Upload size={14} />
              )}
              Upload
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleUpload}
            />

            {/* Reload list */}
            <button
              type="button"
              onClick={loadFiles}
              disabled={isLoading}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-50 transition-all"
              title="Refresh"
            >
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Upload status / error notice */}
        {uploadError && (
          <div className="mx-8 mt-4 p-3.5 bg-rose-50 border border-rose-100 rounded-2xl flex items-center gap-2 text-rose-700 text-xs font-bold animate-in slide-in-from-top-2 duration-300">
            <AlertCircle size={16} />
            <span>Upload failed: {uploadError}</span>
            <button type="button" onClick={() => setUploadError(null)} className="ml-auto hover:opacity-75">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Gallery Area */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 py-16">
              <RefreshCw size={36} className="animate-spin text-brand-primary" />
              <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Scanning media databases...</p>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4 py-16">
              <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-300">
                <ImageIcon size={28} />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {searchQuery ? 'No matching assets found' : 'No visual files in this folder'}
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 bg-brand-primary hover:bg-emerald-700 text-white font-black uppercase tracking-wider text-[10px] rounded-xl transition-all shadow-md"
              >
                Upload First File
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {filteredFiles.map(file => {
                const isSelected = selectedFile?.url === file.url;
                
                return (
                  <div
                    key={file.path}
                    onClick={() => setSelectedFile(file)}
                    onDoubleClick={() => {
                      setSelectedFile(file);
                      onSelect(file.url);
                      onClose();
                    }}
                    className={`group relative aspect-square bg-slate-50 border rounded-2xl overflow-hidden cursor-pointer transition-all hover:shadow-lg ${
                      isSelected 
                        ? 'border-brand-primary ring-4 ring-brand-primary/10 shadow-md scale-[1.02]' 
                        : 'border-slate-100 hover:border-slate-300'
                    }`}
                  >
                    {file.type === 'video' ? (
                      <div className="w-full h-full flex items-center justify-center bg-slate-900/5">
                        <Film size={32} className="text-slate-400 group-hover:scale-110 transition-transform duration-300" />
                      </div>
                    ) : (
                      <img
                        src={file.url}
                        alt={file.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    )}

                    {/* Selected state tick indicator */}
                    {isSelected && (
                      <div className="absolute top-2.5 right-2.5 w-6 h-6 bg-brand-primary text-white rounded-full flex items-center justify-center shadow-lg border border-white/20 animate-in zoom-in-50 duration-200">
                        <Check size={14} className="stroke-[3px]" />
                      </div>
                    )}

                    {/* Dimensions & Size overlay on hover */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/80 via-slate-900/40 to-transparent p-3 opacity-0 group-hover:opacity-100 transition-all flex flex-col justify-end">
                      <p className="text-[10px] text-white font-black truncate">{file.name}</p>
                      <p className="text-[8px] text-slate-300 font-bold uppercase tracking-wider mt-0.5">
                        {formatBytes(file.size)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-8 border-t border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
          <div className="flex-1 min-w-0 pr-4">
            {selectedFile ? (
              <div className="flex items-center gap-3 animate-in fade-in duration-200">
                <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 bg-white flex-shrink-0">
                  {selectedFile.type === 'video' ? (
                    <div className="w-full h-full flex items-center justify-center bg-slate-50">
                      <Film size={18} className="text-slate-400" />
                    </div>
                  ) : (
                    <img src={selectedFile.url} alt="Selected preview" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-800 truncate">{selectedFile.name}</p>
                  <p className="text-[9px] text-brand-primary font-black uppercase tracking-wider">Ready to deploy</p>
                </div>
              </div>
            ) : (
              <p className="text-xs font-bold text-slate-400">Select an asset from the list above to proceed</p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-4 text-xs font-black uppercase tracking-widest text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-2xl transition-all"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedFile}
              onClick={handleConfirmSelect}
              className="px-6 py-4 bg-brand-primary hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl shadow-brand-primary/10 disabled:shadow-none transition-all flex items-center gap-1.5"
            >
              Use Selected Asset
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
