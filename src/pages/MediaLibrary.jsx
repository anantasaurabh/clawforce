import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { taskService, configService, catalogService } from '../services/firestore';
import * as mediaService from '../services/mediaService';
import { db } from '../firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ImageIcon, Upload, Trash2, Search, RefreshCw, Sparkles, X,
  Grid, List, FolderOpen, HardDrive, Film, Check, AlertCircle,
  Download, Copy, ChevronLeft, Eye, Wand2, Ratio, Plus, Bot
} from 'lucide-react';

// Format bytes to human-readable
function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// Format date relative
function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const now = new Date();
  const diff = now - d;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString();
}

export default function MediaLibrary() {
  const { currentUser } = useAuth();

  // Token for backend auth
  const [token, setToken] = useState('');

  // AI Image Creator state
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationTaskId, setGenerationTaskId] = useState(null);
  const [generationStatus, setGenerationStatus] = useState(null); // { status, message }

  // Onboarding / two-stage Image Creator state
  const [showImageCreatorForm, setShowImageCreatorForm] = useState(false);
  const [imageCreatorAgent, setImageCreatorAgent] = useState(null);

  // Reference Image state
  const [refImageUrl, setRefImageUrl] = useState('');
  const [isUploadingRef, setIsUploadingRef] = useState(false);
  const [refImageName, setRefImageName] = useState('');
  const refFileInputRef = useRef(null);

  // Media Gallery state
  const [files, setFiles] = useState([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);
  const [currentFolder, setCurrentFolder] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' or 'list'
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  // Storage usage state
  const [usage, setUsage] = useState({ usedMB: 0, maxMB: 500, percentUsed: 0 });

  // Delete modal state
  const [fileToDelete, setFileToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Preview modal
  const [previewFile, setPreviewFile] = useState(null);

  // Drag & drop
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);
  const dropZoneRef = useRef(null);

  // Initialize: fetch token
  useEffect(() => {
    if (!currentUser?.uid) return;
    configService.initializeGlobalReviewToken(currentUser.uid).then(t => {
      setToken(t);
    });
  }, [currentUser?.uid]);

  // Parse previewUrl from query params and set previewFile
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const previewUrl = searchParams.get('previewUrl');
    if (previewUrl) {
      console.log('[MediaLibrary] previewUrl query parameter detected:', previewUrl);

      // Determine folder from url to align gallery view
      if (previewUrl.includes('/ai-generated/')) {
        setCurrentFolder('ai-generated');
      } else if (previewUrl.includes('/ref-images/')) {
        setCurrentFolder('ref-images');
      }

      // Create a virtual or actual preview file
      const filename = decodeURIComponent(previewUrl.split('/').pop() || 'asset.png');
      const isVideo = previewUrl.toLowerCase().match(/\.(mp4|webm|ogg|mov)$/) !== null;

      setPreviewFile({
        name: filename,
        url: previewUrl,
        path: previewUrl.split('/cdn-clawforce/').pop() || `ai-generated/${filename}`, // fallback path
        size: 0,
        type: isVideo ? 'video' : 'image'
      });

      // Clear the query parameter from the URL bar cleanly without reloading
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }
  }, []);

  // Fetch image-creator agent metadata on mount
  useEffect(() => {
    async function loadAgent() {
      try {
        const agents = await catalogService.getAgents();
        const agent = agents.find(a => a.id === 'image-creator');
        if (agent) {
          setImageCreatorAgent(agent);
        }
      } catch (err) {
        console.error("Failed to load image creator agent metadata:", err);
      }
    }
    loadAgent();
  }, []);

  // Fetch files and usage when token is ready
  useEffect(() => {
    if (!token || !currentUser?.uid) return;
    loadFiles();
    loadUsage();
  }, [token, currentUser?.uid, currentFolder]);

  const loadFiles = useCallback(async () => {
    if (!token || !currentUser?.uid) return;
    setIsLoadingFiles(true);
    try {
      const data = await mediaService.listFiles(currentUser.uid, token, currentFolder);
      setFiles(data.files || []);
    } catch (err) {
      console.error('Failed to load files:', err);
      setFiles([]);
    } finally {
      setIsLoadingFiles(false);
    }
  }, [token, currentUser?.uid, currentFolder]);

  const loadUsage = useCallback(async () => {
    if (!token || !currentUser?.uid) return;
    try {
      const data = await mediaService.getUsage(currentUser.uid, token);
      setUsage(data);
    } catch (err) {
      console.error('Failed to load usage:', err);
    }
  }, [token, currentUser?.uid]);

  // Listen to AI image generation task status in real-time
  useEffect(() => {
    if (!generationTaskId) return;

    console.log(`[MediaLibrary] Listening to task document: ${generationTaskId}`);
    const taskDocRef = doc(db, 'artifacts/clwhq-001/public/data/tasks', generationTaskId);

    const unsubscribe = onSnapshot(taskDocRef, async (docSnap) => {
      if (!docSnap.exists()) return;

      const taskData = docSnap.data();
      console.log(`[MediaLibrary] Task update received: status=${taskData.status}, progress=${taskData.progress}%`);

      if (taskData.status === 'completed') {
        console.log('[MediaLibrary] Task completed! Automatically switching to ai-generated folder...');

        // Hide the status toast
        setGenerationStatus(null);
        setGenerationTaskId(null);

        // Switch to the ai-generated folder
        setCurrentFolder('ai-generated');

        // Fetch files inside 'ai-generated' folder
        setIsLoadingFiles(true);
        try {
          const data = await mediaService.listFiles(currentUser.uid, token, 'ai-generated');
          const fetchedFiles = data.files || [];
          setFiles(fetchedFiles);

          // Find the newly generated image (it should be the most recently modified file in the list)
          const nonDirFiles = fetchedFiles.filter(f => !f.isDirectory && f.url);
          if (nonDirFiles.length > 0) {
            // Sort by modified date to find the newest
            nonDirFiles.sort((a, b) => new Date(b.modifiedAt) - new Date(a.modifiedAt));
            const newestFile = nonDirFiles[0];

            // Automatically open preview modal with the generated image
            console.log('[MediaLibrary] Automatically selecting generated image for preview:', newestFile.name);
            setPreviewFile(newestFile);
          }
        } catch (err) {
          console.error('Failed to reload files after task completion:', err);
        } finally {
          setIsLoadingFiles(false);
          loadUsage(); // Update storage usage
        }
      } else if (taskData.status === 'failed') {
        console.error('[MediaLibrary] Task failed!');
        setGenerationStatus({
          status: 'error',
          message: `Generation failed: ${taskData.metadata?.error || 'AI agent execution failed.'}`
        });
        setGenerationTaskId(null);
        setTimeout(() => setGenerationStatus(null), 8000);
      }
    }, (err) => {
      console.error('[MediaLibrary] Task listener error:', err);
    });

    return () => unsubscribe();
  }, [generationTaskId, token, currentUser?.uid, loadUsage]);

  // Handle file upload
  const handleUpload = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploading(true);

    try {
      for (const file of fileList) {
        await mediaService.uploadFile(currentUser.uid, token, file, currentFolder);
      }
      await loadFiles();
      await loadUsage();
    } catch (err) {
      console.error('Upload failed:', err);
      setGenerationStatus({ status: 'error', message: err.message });
      setTimeout(() => setGenerationStatus(null), 5000);
    } finally {
      setIsUploading(false);
    }
  };

  // Handle file delete
  const handleDelete = async () => {
    if (!fileToDelete) return;
    setIsDeleting(true);
    try {
      await mediaService.deleteFile(currentUser.uid, token, fileToDelete.path);
      setFiles(prev => prev.filter(f => f.path !== fileToDelete.path));
      setFileToDelete(null);
      await loadUsage();
    } catch (err) {
      console.error('Delete failed:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle uploading product reference image
  const handleRefImageUpload = async (file) => {
    if (!file) return;
    setIsUploadingRef(true);
    setRefImageName(file.name);
    setGenerationStatus({ status: 'processing', message: `Uploading reference image: ${file.name}...` });

    try {
      // Upload directly to a dedicated 'ref-images' folder on the CDN
      const res = await mediaService.uploadFile(currentUser.uid, token, file, 'ref-images');
      setRefImageUrl(res.mediaUrl);
      setGenerationStatus({ status: 'success', message: 'Reference image uploaded successfully!' });
      setTimeout(() => setGenerationStatus(null), 3000);
      await loadUsage(); // update usage
    } catch (err) {
      console.error('Reference image upload failed:', err);
      setRefImageName('');
      setRefImageUrl('');
      setGenerationStatus({ status: 'error', message: `Reference upload failed: ${err.message}` });
      setTimeout(() => setGenerationStatus(null), 5000);
    } finally {
      setIsUploadingRef(false);
    }
  };

  // Handle AI image generation
  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setIsGenerating(true);
    setGenerationStatus({ status: 'processing', message: 'Creating image generation task...' });

    try {
      const taskId = await mediaService.createImageTask(
        taskService, currentUser.uid, prompt, aspectRatio, refImageUrl
      );
      setGenerationTaskId(taskId);
      setGenerationStatus({ status: 'processing', message: 'Task created. The AI agent is generating your image...' });
      setPrompt('');
      setRefImageUrl('');
      setRefImageName('');
    } catch (err) {
      console.error('Generation failed:', err);
      setGenerationStatus({ status: 'error', message: 'Failed to create generation task.' });
    } finally {
      setIsGenerating(false);
    }
  };

  // Drag and drop handlers
  const handleDragEnter = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); };
  const handleDragOver = (e) => { e.preventDefault(); e.stopPropagation(); };
  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleUpload(e.dataTransfer.files);
  };

  // Copy URL to clipboard
  const copyUrl = (url) => {
    navigator.clipboard.writeText(url);
    setGenerationStatus({ status: 'success', message: 'URL copied to clipboard!' });
    setTimeout(() => setGenerationStatus(null), 2000);
  };

  // Filter files by search
  const filteredFiles = files.filter(f =>
    !searchQuery || f.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Storage bar color
  const getUsageColor = () => {
    if (usage.percentUsed >= 90) return 'bg-red-500';
    if (usage.percentUsed >= 70) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  const aspectRatios = [
    { label: '1:1', value: '1:1', desc: 'Square' },
    { label: '4:5', value: '4:5', desc: 'Portrait' },
    { label: '16:9', value: '16:9', desc: 'Landscape' },
    { label: '9:16', value: '9:16', desc: 'Story' },
  ];

  return (
    <div className="space-y-4 flex-grow-1">
      <header className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1.5">
          <h1 className="text-4xl md:text-5xl font-black text-slate-900 flex items-center gap-3">
            <ImageIcon className="text-brand-primary" /> Media Center
          </h1>
          <p className="text-slate-400 text-sm md:text-base max-w-2xl font-medium leading-relaxed">
            Create AI-generated visuals, upload your own media, and manage your CDN storage.
          </p>
        </div>

        {/* Subtle, space-saving Storage Indicator */}
        <div className="flex flex-col w-full md:w-56 bg-slate-50 border border-slate-200/60 rounded-xl p-3 flex-shrink-0">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <div className="flex items-center gap-1.5 text-slate-500 font-bold">
              <HardDrive size={13} className="text-slate-400" />
              <span>STORAGE</span>
            </div>
            <span className="font-extrabold text-slate-800">
              {usage.usedMB < 1 ? `${Math.round(usage.usedMB * 1024)} KB` : `${usage.usedMB} MB`}
              <span className="text-slate-300 font-medium mx-0.5">/</span>
              {usage.maxMB >= 1000 ? `${(usage.maxMB / 1000).toFixed(1)} GB` : `${usage.maxMB} MB`}
            </span>
          </div>
          <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${getUsageColor()}`}
              style={{ width: `${Math.min(usage.percentUsed, 100)}%` }}
            />
          </div>
          <div className="flex justify-between items-center mt-1 text-[9px] text-slate-400 font-bold">
            <span>{usage.percentUsed.toFixed(1)}% used</span>
            {usage.maxMB - usage.usedMB > 0 && (
              <span>{(usage.maxMB - usage.usedMB).toFixed(0)} MB free</span>
            )}
          </div>
        </div>
      </header>

      {/* Status Toast */}
      {generationStatus && (
        <div className={`rounded-xl px-4 py-3 text-sm font-bold flex items-center gap-2 animate-in fade-in duration-300 ${generationStatus.status === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
          generationStatus.status === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
            'bg-blue-50 text-blue-700 border border-blue-200'
          }`}>
          {generationStatus.status === 'processing' && <RefreshCw size={14} className="animate-spin" />}
          {generationStatus.status === 'error' && <AlertCircle size={14} />}
          {generationStatus.status === 'success' && <Check size={14} />}
          {generationStatus.message}
          <button onClick={() => setGenerationStatus(null)} className="ml-auto p-1 hover:opacity-70">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Main Two-Panel Layout */}
      <div className="flex flex-col lg:flex-row h-[calc(100vh-240px)] bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Left Panel — AI Image Creator */}
        <div className="w-full lg:w-[380px] lg:min-w-[340px] lg:max-w-[420px] border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-gradient-to-b from-slate-50 to-white">
          <div className="px-5 py-4 border-b border-slate-200 bg-white/80 backdrop-blur-sm flex items-center gap-2">
            <Sparkles size={16} className="text-brand-primary" />
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">AI Image Creator</h3>
          </div>

          <div className="flex-1 overflow-y-auto px-5 flex flex-col">
            {!showImageCreatorForm ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center animate-in fade-in duration-300">
                <div className="flex flex-col items-center max-w-sm w-full">
                  <div className="w-44 h-56">
                    {imageCreatorAgent?.imageUrl ? (
                      <img src={imageCreatorAgent.imageUrl} alt="Pictor" className="w-full h-full object-cover rounded-2xl" />
                    ) : imageCreatorAgent?.avatar ? (
                      <img src={imageCreatorAgent.avatar} alt="Pictor" className="w-full h-full object-cover rounded-2xl" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-300 rounded-2xl border-2 border-dashed border-slate-200 shadow-inner">
                        <Bot size={64} />
                      </div>
                    )}
                  </div>

                  <h3 className="text-xl font-black text-slate-900 mb-2">Pictor</h3>

                  <p className="text-sm text-slate-600 leading-relaxed mb-6 font-medium">
                    Hey, I am Pictor! I will create a pixel-perfect image, just let me know your preferred style. You may attach a reference image and I will modify or improve it.
                  </p>

                  <style>{`
                    @keyframes borderGlow {
                      0% { background-position: 0% 50%; }
                      50% { background-position: 100% 50%; }
                      100% { background-position: 0% 50%; }
                    }
                  `}</style>

                  <button
                    onClick={() => setShowImageCreatorForm(true)}
                    className="relative group overflow-hidden p-[2px] rounded-2xl shadow-[0_0_20px_rgba(16,185,129,0.2)] hover:shadow-[0_0_35px_rgba(16,185,129,0.4)] transition-all duration-500"
                  >
                    <div
                      className="absolute inset-0 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600 rounded-2xl"
                      style={{
                        backgroundSize: '200% 200%',
                        animation: 'borderGlow 3s ease infinite'
                      }}
                    />
                    <div className="relative px-8 py-3.5 bg-white text-emerald-600 font-black rounded-[14px] uppercase tracking-widest text-xs flex items-center gap-2 group-hover:bg-emerald-50/90 transition-all duration-300">
                      <Plus size={16} className="stroke-[3px]" />
                      Create Image
                    </div>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5 animate-in fade-in slide-in-from-left-5 duration-300 w-full">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2.5 flex-1">
                    <div className="w-9 h-9 rounded-full bg-slate-200 border border-slate-300/40 flex items-center justify-center overflow-hidden flex-shrink-0 shadow-sm">
                      {imageCreatorAgent?.imageUrl ? (
                        <img src={imageCreatorAgent.imageUrl} alt="Pictor" className="w-full h-full object-cover" />
                      ) : imageCreatorAgent?.avatar ? (
                        <img src={imageCreatorAgent.avatar} alt="Pictor" className="w-full h-full object-cover" />
                      ) : (
                        <img src="https://api.dicebear.com/7.x/bottts/svg?seed=image-creator" alt="Pictor" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-800">Pictor</p>
                      <p className="text-[10px] text-slate-400 font-bold">Image Details & Style</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowImageCreatorForm(false)}
                    className="text-[10px] font-black text-slate-400 hover:text-slate-600 uppercase tracking-widest transition-colors flex-shrink-0 pt-2"
                  >
                    Back
                  </button>
                </div>

                {/* Prompt Input */}
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 ml-1 flex items-center gap-1.5">
                    <Wand2 size={10} />
                    Describe your image
                  </label>
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="E.g., A modern, minimalist product showcase for a SaaS dashboard with gradient backgrounds and floating UI elements..."
                    className="w-full h-28 p-3 text-sm bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary resize-none shadow-inner outline-none transition-all"
                  />
                </div>

                {/* Product Reference Image (Optional) */}
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 ml-1 flex items-center gap-1.5">
                    <ImageIcon className="text-slate-400" size={10} />
                    Product Reference Image (Optional)
                  </label>

                  {refImageUrl ? (
                    /* Uploaded State */
                    <div className="relative flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-xl shadow-sm">
                      <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-100 bg-slate-50 flex-shrink-0">
                        <img src={refImageUrl} alt="Reference product" className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-700 truncate">{refImageName || 'product-reference.png'}</p>
                        <p className="text-[9px] text-emerald-600 font-bold uppercase tracking-wider">Ready as guide</p>
                      </div>
                      <button
                        onClick={() => { setRefImageUrl(''); setRefImageName(''); }}
                        className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-all"
                        title="Remove reference"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    /* Upload Prompt State */
                    <>
                      <button
                        onClick={() => refFileInputRef.current?.click()}
                        disabled={isUploadingRef}
                        className="w-full py-4 border border-dashed border-slate-200 hover:border-brand-primary rounded-xl bg-white hover:bg-brand-primary/[0.02] flex flex-col items-center justify-center gap-1.5 transition-all text-slate-400 hover:text-brand-primary shadow-sm"
                      >
                        {isUploadingRef ? (
                          <RefreshCw size={18} className="animate-spin text-brand-primary" />
                        ) : (
                          <Upload size={18} />
                        )}
                        <span className="text-xs font-bold">{isUploadingRef ? 'Uploading photo...' : 'Upload product photo'}</span>
                        <span className="text-[9px] font-medium opacity-70">PNG, JPG up to 10MB</span>
                      </button>
                      <p className="text-[9px] text-slate-400 text-center font-medium mt-1">
                        Tip: Or hover/click any gallery image on the right and select the ✨ icon!
                      </p>
                    </>
                  )}
                  <input
                    ref={refFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleRefImageUpload(e.target.files?.[0])}
                  />
                </div>

                {/* Aspect Ratio Selection */}
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-400 ml-1 flex items-center gap-1.5">
                    <Ratio size={10} />
                    Aspect Ratio
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {aspectRatios.map(ar => (
                      <button
                        key={ar.value}
                        onClick={() => setAspectRatio(ar.value)}
                        className={`flex flex-col items-center gap-1 p-2.5 rounded-xl border text-xs font-bold transition-all ${aspectRatio === ar.value
                          ? 'bg-brand-primary/10 border-brand-primary text-brand-primary shadow-sm'
                          : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                          }`}
                      >
                        <span className="text-sm font-black">{ar.label}</span>
                        <span className="text-[9px] font-medium opacity-70">{ar.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Generate Button */}
                <button
                  onClick={handleGenerate}
                  disabled={isGenerating || !prompt.trim()}
                  className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-600/20"
                >
                  {isGenerating ? (
                    <RefreshCw size={18} className="animate-spin" />
                  ) : (
                    <Sparkles size={18} />
                  )}
                  {isGenerating ? 'Creating Task...' : 'Generate Image'}
                </button>

                {/* Info Note */}
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    <span className="font-bold text-slate-500">How it works:</span> Your prompt creates a task for the AI Image Creator agent.
                    The generated image will automatically appear in the <span className="font-bold">AI Generated</span> folder.
                    Check the <span className="font-bold">Taskboard</span> for real-time progress.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Panel — Media Gallery */}
        <div className="flex-1 flex flex-col overflow-hidden"
          ref={dropZoneRef}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {/* Gallery Toolbar */}
          <div className="px-5 py-3 border-b border-slate-200 bg-white flex items-center gap-3 flex-wrap">
            {/* Breadcrumb / folder navigation */}
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {currentFolder ? (
                <>
                  <button
                    onClick={() => setCurrentFolder('')}
                    className="text-xs font-bold text-slate-400 hover:text-brand-primary transition-colors"
                  >
                    My Files
                  </button>
                  <span className="text-slate-300 text-xs">/</span>
                  <span className="text-xs font-bold text-slate-800">{currentFolder}</span>
                  <button
                    onClick={() => setCurrentFolder('')}
                    className="ml-1 p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <ChevronLeft size={12} />
                  </button>
                </>
              ) : (
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">My Files</span>
              )}
            </div>

            <div className="flex-1" />

            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-300" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary outline-none w-36 transition-all focus:w-48"
              />
            </div>

            {/* View toggle */}
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md transition-all ${viewMode === 'grid' ? 'bg-white shadow-sm text-brand-primary' : 'text-slate-400'}`}
              >
                <Grid size={14} />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-md transition-all ${viewMode === 'list' ? 'bg-white shadow-sm text-brand-primary' : 'text-slate-400'}`}
              >
                <List size={14} />
              </button>
            </div>

            {/* Upload button */}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-primary text-white text-xs font-bold rounded-lg hover:bg-brand-primary/90 transition-all disabled:opacity-50 shadow-sm"
            >
              {isUploading ? <RefreshCw size={12} className="animate-spin" /> : <Upload size={12} />}
              Upload
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files)}
            />

            {/* Refresh */}
            <button
              onClick={loadFiles}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-colors"
              title="Refresh"
            >
              <RefreshCw size={14} />
            </button>
          </div>

          {/* Drag overlay */}
          {isDragging && (
            <div className="absolute inset-0 bg-brand-primary/10 backdrop-blur-sm z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-brand-primary">
              <div className="flex flex-col items-center gap-2 text-brand-primary">
                <Upload size={40} />
                <p className="text-lg font-bold">Drop files to upload</p>
              </div>
            </div>
          )}

          {/* Files Area */}
          <div className="flex-1 overflow-y-auto p-4">
            {isLoadingFiles ? (
              <div className="flex items-center justify-center h-full">
                <RefreshCw size={24} className="animate-spin text-slate-300" />
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 space-y-4">
                <div className="w-20 h-20 rounded-2xl bg-slate-100 flex items-center justify-center">
                  <FolderOpen size={32} className="text-slate-300" />
                </div>
                <p className="text-sm font-medium">
                  {searchQuery ? 'No files matching your search.' : currentFolder ? 'This folder is empty.' : 'No media files yet.'}
                </p>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2 bg-brand-primary text-white text-sm font-bold rounded-xl hover:bg-brand-primary/90 transition-all shadow-md"
                >
                  <Upload size={16} />
                  Upload Your First File
                </button>
              </div>
            ) : viewMode === 'grid' ? (
              /* Grid View */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                {filteredFiles.map(file => (
                  <div key={file.path} className="group relative">
                    {file.isDirectory ? (
                      <button
                        onClick={() => setCurrentFolder(file.name)}
                        className="w-full aspect-square bg-slate-50 border border-slate-200 rounded-xl flex flex-col items-center justify-center gap-2 hover:border-brand-primary hover:bg-brand-primary/5 transition-all"
                      >
                        <FolderOpen size={28} className="text-amber-500" />
                        <span className="text-xs font-bold text-slate-600 truncate max-w-[90%]">{file.name}</span>
                      </button>
                    ) : (
                      <div className="relative aspect-square bg-slate-100 border border-slate-200 rounded-xl overflow-hidden hover:border-brand-primary hover:shadow-md transition-all cursor-pointer"
                        onClick={() => setPreviewFile(file)}
                      >
                        {file.type === 'video' ? (
                          <div className="w-full h-full flex items-center justify-center bg-slate-900/5">
                            <Film size={28} className="text-slate-400" />
                          </div>
                        ) : (
                          <img
                            src={file.url}
                            alt={file.name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        )}
                        {/* AI badge */}
                        {file.path.startsWith('ai-generated') && (
                          <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-violet-600 text-white text-[8px] font-black uppercase tracking-wider rounded-md">
                            AI
                          </div>
                        )}
                        {/* Hover overlay */}
                        <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 transition-all flex items-end justify-between p-2 opacity-0 group-hover:opacity-100">
                          <span className="text-[9px] text-white font-bold truncate max-w-[70%] bg-black/30 px-1.5 py-0.5 rounded">
                            {formatBytes(file.size)}
                          </span>
                          <div className="flex gap-1">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setRefImageUrl(file.url);
                                setRefImageName(file.name);
                                setGenerationStatus({ status: 'success', message: 'Set as generation reference!' });
                                setTimeout(() => setGenerationStatus(null), 2000);
                              }}
                              className="p-1.5 bg-white/90 rounded-lg text-brand-primary hover:bg-white transition-colors"
                              title="Use as Reference"
                            >
                              <Wand2 size={10} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); copyUrl(file.url); }}
                              className="p-1.5 bg-white/90 rounded-lg text-slate-700 hover:bg-white transition-colors"
                              title="Copy URL"
                            >
                              <Copy size={10} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); setFileToDelete(file); }}
                              className="p-1.5 bg-white/90 rounded-lg text-red-600 hover:bg-white transition-colors"
                              title="Delete"
                            >
                              <Trash2 size={10} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                    {!file.isDirectory && (
                      <p className="text-[10px] text-slate-500 mt-1.5 truncate font-medium px-0.5" title={file.name}>
                        {file.name}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              /* List View */
              <div className="space-y-1">
                {filteredFiles.map(file => (
                  <div
                    key={file.path}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 transition-colors group cursor-pointer"
                    onClick={() => file.isDirectory ? setCurrentFolder(file.name) : setPreviewFile(file)}
                  >
                    {file.isDirectory ? (
                      <FolderOpen size={18} className="text-amber-500 flex-shrink-0" />
                    ) : file.type === 'video' ? (
                      <Film size={18} className="text-blue-500 flex-shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-100 flex-shrink-0 border border-slate-200">
                        <img src={file.url} alt="" className="w-full h-full object-cover" loading="lazy" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-800 truncate">{file.name}</p>
                      {!file.isDirectory && (
                        <p className="text-[10px] text-slate-400">
                          {formatBytes(file.size)} · {formatDate(file.modifiedAt)}
                          {file.path.startsWith('ai-generated') && (
                            <span className="ml-2 px-1.5 py-0.5 bg-violet-100 text-violet-700 rounded text-[8px] font-bold uppercase">AI</span>
                          )}
                        </p>
                      )}
                    </div>
                    {!file.isDirectory && (
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setRefImageUrl(file.url);
                            setRefImageName(file.name);
                            setGenerationStatus({ status: 'success', message: 'Set as generation reference!' });
                            setTimeout(() => setGenerationStatus(null), 2000);
                          }}
                          className="p-1.5 text-slate-400 hover:text-brand-primary hover:bg-brand-primary/10 rounded-lg transition-colors"
                          title="Use as Reference"
                        >
                          <Wand2 size={14} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); copyUrl(file.url); }}
                          className="p-1.5 text-slate-400 hover:text-brand-primary hover:bg-brand-primary/10 rounded-lg transition-colors"
                          title="Copy URL"
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setFileToDelete(file); }}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {fileToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-in fade-in zoom-in duration-200 border border-slate-100">
            <div className="flex items-center gap-3 text-rose-600 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center">
                <Trash2 size={20} />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Delete File?</h3>
            </div>
            <p className="text-sm text-slate-500 mb-6 leading-relaxed">
              Are you sure you want to delete <strong>{fileToDelete.name}</strong>? This action cannot be undone and will free up {formatBytes(fileToDelete.size)} of storage.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                disabled={isDeleting}
                onClick={() => setFileToDelete(null)}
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

      {/* Preview Modal */}
      {previewFile && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-50 flex items-center justify-center p-6" onClick={() => setPreviewFile(null)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden animate-in fade-in zoom-in duration-200" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <Eye size={16} className="text-brand-primary flex-shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 truncate">{previewFile.name}</h3>
                {previewFile.path.startsWith('ai-generated') && (
                  <span className="px-2 py-0.5 bg-violet-100 text-violet-700 rounded-md text-[9px] font-bold uppercase flex-shrink-0">AI Generated</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 font-medium">{formatBytes(previewFile.size)}</span>
                <button
                  onClick={() => {
                    setRefImageUrl(previewFile.url);
                    setRefImageName(previewFile.name);
                    setPreviewFile(null);
                    setGenerationStatus({ status: 'success', message: 'Set as generation reference!' });
                    setTimeout(() => setGenerationStatus(null), 2000);
                  }}
                  className="p-2 text-slate-400 hover:text-brand-primary hover:bg-slate-50 rounded-lg transition-colors"
                  title="Use as Reference"
                >
                  <Wand2 size={16} />
                </button>
                <button
                  onClick={() => copyUrl(previewFile.url)}
                  className="p-2 text-slate-400 hover:text-brand-primary hover:bg-slate-50 rounded-lg transition-colors"
                  title="Copy URL"
                >
                  <Copy size={16} />
                </button>
                <a
                  href={previewFile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 text-slate-400 hover:text-brand-primary hover:bg-slate-50 rounded-lg transition-colors"
                  title="Open in new tab"
                >
                  <Download size={16} />
                </a>
                <button
                  onClick={() => setPreviewFile(null)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-slate-50 p-4" style={{ maxHeight: 'calc(90vh - 70px)' }}>
              {previewFile.type === 'video' ? (
                <video src={previewFile.url} controls className="max-w-full max-h-[70vh] rounded-lg" />
              ) : (
                <img src={previewFile.url} alt={previewFile.name} className="max-w-full max-h-[70vh] rounded-lg object-contain shadow-lg" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
