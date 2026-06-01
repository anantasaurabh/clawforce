import React, { useState, useEffect } from 'react';
import {
  Plus,
  Bot,
  Edit,
  Trash2,
  X,
  Loader2,
  Shield,
  Zap,
  Info,
  Settings2,
  Check,
  Search,
  Box,
  Code,
  Globe,
  Mail,
  BarChart,
  ShieldCheck,
  Upload,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minimize2,
  Eye,
  EyeOff
} from 'lucide-react';
import { catalogService } from '../services/firestore';
import { useAuth } from '../contexts/AuthContext';
import RichTextEditor from '../components/RichTextEditor';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

const DynamicActionRow = React.memo(({ action, index, onUpdate, onRemove }) => {
  return (
    <div className="flex items-center gap-3 bg-white p-3 rounded-xl border border-slate-100 shadow-sm w-full">
      <div className="w-1/4 min-w-[120px]">
        <input
          placeholder="Button Label"
          value={action.label || ''}
          className="w-full text-sm font-bold bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all text-slate-700"
          onChange={(e) => onUpdate(index, 'label', e.target.value)}
        />
      </div>
      <div className="flex-1 min-w-[200px]">
        <input
          placeholder="Action URL (use {{userId}} and {{secretToken}} placeholders)"
          value={action.url || ''}
          className="w-full text-sm font-medium bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all text-slate-600"
          onChange={(e) => onUpdate(index, 'url', e.target.value)}
        />
      </div>
      <div className="shrink-0">
        <button
          type="button"
          onClick={() => onRemove(index)}
          className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
});

const ConfigFieldRow = React.memo(({ field, index, onUpdate, onRemove }) => {
  return (
    <div className="flex flex-col gap-3 bg-white p-4 rounded-xl border border-slate-100 shadow-sm w-full">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <input
            placeholder="Field Label (e.g. Create Image)"
            value={field.label || ''}
            className="w-full text-sm font-bold bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-slate-700"
            onChange={(e) => onUpdate(index, 'label', e.target.value)}
          />
        </div>
        <div className="w-1/3">
          <input
            placeholder="Slug (e.g. create-image)"
            value={field.slug || ''}
            className="w-full text-xs font-mono bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all text-slate-500"
            onChange={(e) => onUpdate(index, 'slug', e.target.value)}
          />
        </div>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => onRemove(index)}
            className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
          >
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="w-1/4">
          <select
            value={field.type || 'checkbox'}
            className="w-full text-xs font-bold bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            onChange={(e) => onUpdate(index, 'type', e.target.value)}
          >
            <option value="checkbox">Checkbox</option>
            <option value="text">Text Input</option>
            <option value="textarea">Textarea</option>
          </select>
        </div>
        <div className="flex-1">
          <input
            placeholder="Hint/Description for the user..."
            value={field.hint || ''}
            className="w-full text-xs bg-slate-50/80 border border-slate-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all text-slate-500"
            onChange={(e) => onUpdate(index, 'hint', e.target.value)}
          />
        </div>
      </div>
    </div>
  );
});

const InstructionsSection = React.memo(({ value, onChange, isExpanded, onToggleExpand }) => {
  return (
    <div className={cn(
      "space-y-2 transition-all duration-300",
      isExpanded ? "fixed inset-8 z-[60] bg-white p-8 rounded-2xl shadow-2xl flex flex-col" : "relative"
    )}>
      <div className="flex items-center justify-between ml-1">
        <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
          Operational Instructions
          <span className="text-[8px] font-bold text-slate-300">(System Parameters)</span>
        </label>
        <button 
          type="button"
          onClick={onToggleExpand}
          className="p-1 px-2 hover:bg-slate-100 rounded text-slate-400 hover:text-emerald-600 transition-colors flex items-center gap-1 text-[10px] font-bold"
        >
          {isExpanded ? (
            <>
              <Minimize2 size={12} /> Exit Fullscreen
            </>
          ) : (
            <>
              <Maximize2 size={12} /> Maximize
            </>
          )}
        </button>
      </div>
      <div className={cn(isExpanded ? "flex-1 overflow-hidden" : "")}>
        <RichTextEditor
          value={value}
          onChange={onChange}
          placeholder="Setup steps, verification links, etc..."
          className={isExpanded ? "h-full" : ""}
        />
      </div>
    </div>
  );
});

const DynamicActionsSection = React.memo(({ actions, onAdd, onUpdate, onRemove }) => {
  return (
    <div className="p-5 bg-slate-50 rounded-[1.5rem] space-y-4 border border-slate-100">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap size={14} className="text-amber-600" />
          <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Dynamic Action Buttons</span>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-200 rounded-lg text-[8px] font-black uppercase tracking-widest text-amber-800 hover:border-amber-600 transition-all shadow-sm"
        >
          <Plus size={10} /> Add Button
        </button>
      </div>

      <div className="space-y-2">
        {(!actions || actions.length === 0) ? (
          <p className="text-center py-2 text-[10px] text-slate-400 font-medium italic">No dynamic buttons defined.</p>
        ) : actions.map((action, index) => (
          <DynamicActionRow
            key={index}
            action={action}
            index={index}
            onUpdate={onUpdate}
            onRemove={onRemove}
          />
        ))}
      </div>
    </div>
  );
});

const ConfigFieldsSection = React.memo(({ fields, onAdd, onUpdate, onRemove }) => {
  return (
    <div className="p-5 bg-slate-50 rounded-[1.5rem] space-y-4 border border-slate-100">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Settings2 size={14} className="text-emerald-600" />
          <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Extra Configuration Fields</span>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-200 rounded-lg text-[8px] font-black uppercase tracking-widest text-emerald-800 hover:border-emerald-600 transition-all shadow-sm"
        >
          <Plus size={10} /> Add Field
        </button>
      </div>

      <div className="space-y-3">
        {(!fields || fields.length === 0) ? (
          <p className="text-center py-2 text-[10px] text-slate-400 font-medium italic">No extra config fields defined.</p>
        ) : fields.map((field, index) => (
          <ConfigFieldRow
            key={index}
            field={field}
            index={index}
            onUpdate={onUpdate}
            onRemove={onRemove}
          />
        ))}
      </div>
    </div>
  );
});

const AuthorizationSection = React.memo(({ authGroups, authApps, requiredAuths, onChange }) => {
  const groupedAuths = React.useMemo(() => {
    return authGroups.map(group => {
      const groupApps = authApps.filter(app => app.groupId === group.id);
      return { ...group, apps: groupApps };
    }).filter(g => g.apps.length > 0);
  }, [authApps, authGroups]);

  const otherAuths = React.useMemo(() => {
    return authApps.filter(app => !app.groupId || !authGroups.find(g => g.id === app.groupId));
  }, [authApps, authGroups]);

  if (authApps.length === 0) {
    return <p className="text-xs text-slate-400 italic">No authorization apps defined by Superadmin.</p>;
  }

  return (
    <div className="space-y-6">
      {groupedAuths.map((group) => (
        <div key={group.id} className="space-y-2">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-2">
            <div className="w-1 h-1 rounded-full bg-slate-300" />
            {group.name}
          </div>
          <div className="grid grid-cols-1 gap-2">
            {group.apps.map((provider) => (
              <label key={provider.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-50 bg-white hover:border-emerald-100 transition-all cursor-pointer group">
                <input
                  type="checkbox"
                  checked={requiredAuths.includes(provider.id)}
                  onChange={(e) => {
                    const current = [...requiredAuths];
                    if (e.target.checked) {
                      onChange([...current, provider.id]);
                    } else {
                      onChange(current.filter(id => id !== provider.id));
                    }
                  }}
                  className="w-4 h-4 rounded border-slate-200 text-emerald-600 focus:ring-emerald-600/20"
                />
                <span className="text-[11px] font-bold text-slate-600 group-hover:text-slate-900 transition-colors uppercase tracking-tight">
                  {provider.name}
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
      
      {otherAuths.length > 0 && (
        <div className="space-y-2">
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Other</div>
          <div className="grid grid-cols-1 gap-2">
            {otherAuths.map((provider) => (
              <label key={provider.id} className="flex items-center gap-3 p-3 rounded-xl border border-slate-50 bg-white hover:border-emerald-100 transition-all cursor-pointer group">
                <input
                  type="checkbox"
                  checked={requiredAuths.includes(provider.id)}
                  onChange={(e) => {
                    const current = [...requiredAuths];
                    if (e.target.checked) {
                      onChange([...current, provider.id]);
                    } else {
                      onChange(current.filter(id => id !== provider.id));
                    }
                  }}
                  className="w-4 h-4 rounded border-slate-200 text-emerald-600 focus:ring-emerald-600/20"
                />
                <span className="text-[11px] font-bold text-slate-600 group-hover:text-slate-900 transition-colors uppercase tracking-tight">
                  {provider.name}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

export default function Agents() {
  const [agents, setAgents] = useState([]);
  const [categories, setCategories] = useState([]);
  const [authApps, setAuthApps] = useState([]);
  const [authGroups, setAuthGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');

  const { isAdmin } = useAuth();

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const [agts, cats, apps, grps] = await Promise.all([
        catalogService.getAgents(),
        catalogService.getCategories(),
        catalogService.getAuthApps(),
        catalogService.getAuthGroups()
      ]);
      setAgents(agts);
      setCategories(cats);
      setAuthApps(apps);
      setAuthGroups(grps);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const filteredAgents = agents.filter(agent => {
    if (!isAdmin && agent.status === 'unpublished') return false;

    const matchesCategory = activeCategory === 'All' || agent.category === activeCategory;
    const matchesSearch =
      agent.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      agent.id?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleEdit = (agent) => {
    setEditingAgent(agent);
    setShowModal(true);
  };

  const handleCreate = () => {
    setEditingAgent(null);
    setShowModal(true);
  };

  const handleTogglePublish = async (agent) => {
    const newStatus = agent.status === 'unpublished' ? 'published' : 'unpublished';
    try {
      setLoading(true);
      await catalogService.updateAgent(agent.id, { status: newStatus });
      await fetchData();
    } catch (err) {
      console.error(err);
      alert('Error updating agent status.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (window.confirm(`Are you sure you want to decomtask agent "${name}"? This action cannot be undone.`)) {
      try {
        setLoading(true);
        await catalogService.deleteAgent(id);
        await fetchData();
      } catch (err) {
        console.error(err);
        alert('Error decomtasking agent.');
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-black text-slate-900 flex items-center gap-3">
            <Bot className="text-brand-primary" /> Agent Registry
          </h1>
          <p className="text-slate-500 mt-1 font-medium">Configure AI operatives, endpoint schemas, and operational parameters.</p>
        </div>
        {isAdmin && (
          <button
            onClick={handleCreate}
            className="flex items-center gap-2 px-6 py-3 bg-emerald-800 text-white font-bold rounded-2xl hover:bg-emerald-900 transition-all shadow-lg shadow-emerald-800/20 shrink-0"
          >
            <Plus size={20} />
            Deploy New Agent
          </button>
        )}
      </div>

      <div className="flex flex-col lg:flex-row items-center justify-between gap-6 mt-10 w-full min-w-0">
        <div className="flex bg-white p-1 rounded-[1.5rem] border border-slate-100 shadow-sm w-full lg:flex-1 lg:max-w-4xl min-w-0 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveCategory('All')}
            className={cn(
              "px-6 py-3 rounded-xl text-sm font-bold transition-all whitespace-nowrap",
              activeCategory === 'All'
                ? "bg-slate-50 text-emerald-800 shadow-inner"
                : "text-slate-400 hover:text-slate-600"
            )}
          >
            All Agents
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                "px-6 py-3 rounded-xl text-sm font-bold transition-all whitespace-nowrap",
                activeCategory === cat.id
                  ? "bg-slate-50 text-emerald-800 shadow-inner"
                  : "text-slate-400 hover:text-slate-600"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:max-w-md lg:shrink-0 group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-emerald-600 transition-colors" size={20} />
          <input
            type="text"
            placeholder="Search by agent name or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-4 py-4 bg-white border border-slate-100 rounded-[1.5rem] text-sm focus:outline-none focus:ring-4 focus:ring-emerald-600/5 focus:border-emerald-600 shadow-sm transition-all"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8 mt-6">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 animate-pulse h-[320px]" />
          ))
        ) : filteredAgents.map((agent) => {
          const cat = categories.find(c => c.id === agent.category);

          return (
            <div
              key={agent.id}
              className={cn(
                "p-8 rounded-[2.5rem] border transition-all group relative overflow-hidden flex flex-col",
                agent.status === 'unpublished'
                  ? "bg-slate-50/50 border-dashed border-slate-300 shadow-none hover:shadow-md hover:border-slate-400 opacity-85 hover:opacity-100"
                  : "bg-white border-slate-100 shadow-[0_20px_50px_rgba(0,0,0,0.02)] hover:shadow-xl"
              )}
            >
              <div className="flex items-start justify-between mb-6">
                <div className={cn("w-14 h-20 rounded-xl overflow-hidden shadow-lg bg-slate-100 flex items-center justify-center")}>
                  {agent.imageUrl ? (
                    <img src={agent.imageUrl} alt={agent.name} className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="text-slate-300" size={24} />
                  )}
                </div>
                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => handleTogglePublish(agent)}
                        className={cn(
                          "p-3 rounded-2xl transition-all",
                          agent.status === 'unpublished'
                            ? "text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50"
                            : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        )}
                        title={agent.status === 'unpublished' ? "Publish Agent" : "Unpublish Agent"}
                      >
                        {agent.status === 'unpublished' ? <Eye size={20} /> : <EyeOff size={20} />}
                      </button>
                      <button
                        onClick={() => handleEdit(agent)}
                        className="p-3 text-slate-400 hover:text-emerald-800 hover:bg-emerald-50 rounded-2xl transition-all"
                        title="Edit Configuration"
                      >
                        <Edit size={20} />
                      </button>
                      <button
                        onClick={() => handleDelete(agent.id, agent.name)}
                        className="p-3 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-2xl transition-all"
                        title="Decomtask Agent"
                      >
                        <Trash2 size={20} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <span className={cn(
                    "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border",
                    agent.tier === 'premium' ? "bg-amber-50 text-amber-700 border-amber-100" : "bg-slate-50 text-slate-500 border-slate-100"
                  )}>
                    {agent.tier}
                  </span>
                  {agent.releaseStatus && (
                    <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border bg-rose-50 text-rose-700 border-rose-100">
                      {agent.releaseStatus}
                    </span>
                  )}
                  {agent.status === 'unpublished' && (
                    <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border bg-rose-50 text-rose-700 border-rose-100 flex items-center gap-1">
                      <EyeOff size={10} /> Unpublished
                    </span>
                  )}
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{cat?.label || agent.category}</span>
                </div>
                <h3 className="text-2xl font-black text-slate-900 mb-3">{agent.name}</h3>
                <p className="text-slate-500 text-sm leading-relaxed font-medium line-clamp-2">
                  {agent.description}
                </p>
              </div>

              <div className="mt-6 pt-6 border-t border-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Operational</span>
                </div>
                <div className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em]">
                  ID: {agent.id}
                </div>
              </div>

              {/* Decorative background slug */}
              <div className={cn("absolute -bottom-10 -right-10 w-40 h-40 rounded-full opacity-[0.02] transition-transform group-hover:scale-110", cat?.color || 'bg-slate-500')} />
            </div>
          );
        })}
      </div>

      {showModal && (
        <AgentModal
          agent={editingAgent}
          categories={categories}
          authApps={authApps}
          authGroups={authGroups}
          onClose={() => { setShowModal(false); setEditingAgent(null); }}
          onSuccess={() => {
            setShowModal(false);
            setEditingAgent(null);
            fetchData();
          }}
        />
      )}
    </div>
  );
}

function AgentModal({ agent, categories, authApps, authGroups, onClose, onSuccess }) {
  const [loading, setLoading] = useState(false);
  const isEdit = !!agent;

  const [formData, setFormData] = useState({
    id: agent?.id || '',
    name: agent?.name || '',
    description: agent?.description || '',
    category: agent?.category || categories[0]?.id || '',
    tier: agent?.tier || 'basic',
    imageUrl: agent?.imageUrl || '',
    instructions: agent?.instructions || '',
    requiredAuths: Array.isArray(agent?.requiredAuths) ? agent.requiredAuths : [],
    customActions: Array.isArray(agent?.customActions) ? agent.customActions : [],
    configFields: Array.isArray(agent?.configFields) ? agent.configFields : [],
    releaseStatus: agent?.releaseStatus || '',
    status: agent?.status || 'published'
  });
  const [imagePreview, setImagePreview] = useState(agent?.imageUrl || '');
  const fileInputRef = React.useRef(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const addCustomAction = React.useCallback(() => {
    setFormData(prev => ({
      ...prev,
      customActions: [...(prev.customActions || []), { label: '', url: '' }]
    }));
  }, []);

  const removeCustomAction = React.useCallback((index) => {
    setFormData(prev => ({
      ...prev,
      customActions: (prev.customActions || []).filter((_, i) => i !== index)
    }));
  }, []);

  const updateCustomAction = React.useCallback((index, field, value) => {
    setFormData(prev => {
      const newActions = [...(prev.customActions || [])];
      if (newActions[index]) {
        newActions[index] = { ...newActions[index], [field]: value };
      }
      return { ...prev, customActions: newActions };
    });
  }, []);

  const addConfigField = React.useCallback(() => {
    setFormData(prev => ({
      ...prev,
      configFields: [...(prev.configFields || []), { label: '', slug: '', type: 'checkbox', hint: '' }]
    }));
  }, []);

  const removeConfigField = React.useCallback((index) => {
    setFormData(prev => ({
      ...prev,
      configFields: (prev.configFields || []).filter((_, i) => i !== index)
    }));
  }, []);

  const updateConfigField = React.useCallback((index, field, value) => {
    setFormData(prev => {
      const newFields = [...(prev.configFields || [])];
      if (newFields[index]) {
        newFields[index] = { ...newFields[index], [field]: value };
      }
      return { ...prev, configFields: newFields };
    });
  }, []);

  const handleInstructionsChange = React.useCallback((val) => {
    setFormData(prev => ({ ...prev, instructions: val }));
  }, []);

  const handleRequiredAuthsChange = React.useCallback((val) => {
    setFormData(prev => ({ ...prev, requiredAuths: val }));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    try {
      setLoading(true);

      const { id, ...cleanData } = formData;
      const subtaskData = { ...cleanData, imageUrl: imagePreview };

      if (isEdit) {
        await catalogService.updateAgent(agent.id, subtaskData);
      } else {
        const docId = id.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        await catalogService.createAgent(docId, subtaskData);
      }
      onSuccess();
    } catch (err) {
      console.error(err);
      alert('Error deploying agent configuration.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60 transition-opacity" onClick={onClose} />

      <div className="bg-white max-w-5xl w-full rounded-[0.5rem] shadow-2xl relative overflow-hidden animate-in fade-in zoom-in-95 duration-300 flex flex-col max-h-[90vh]">
        <header className="p-8 pb-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-3xl font-black text-slate-900 ">
              {isEdit ? 'Reconfigure Agent' : 'Deploy New Agent'}
            </h2>
            <p className="text-slate-500 font-medium text-sm mt-1">Configure persona, functional tier, and parameters.</p>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600">
            <X size={24} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-8 pt-4 space-y-6 overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-12 gap-8">
            {/* Left Column: Media & Primary Info */}
            <div className="col-span-full lg:col-span-4 space-y-6">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="relative h-80 w-60 mx-auto rounded-[8px] border-2 border-dashed border-slate-200 hover:border-emerald-600 transition-all cursor-pointer overflow-hidden group/img bg-slate-50 flex flex-col items-center justify-center gap-2 shrink-0"
              >
                {imagePreview ? (
                  <>
                    <img src={imagePreview} className="w-full h-full object-cover" alt="Preview" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                      <Upload className="text-white" size={24} />
                    </div>
                  </>
                ) : (
                  <>
                    <Bot className="text-slate-200" size={64} />
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center px-6">Click to upload operative portrait</span>
                  </>
                )}
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        const img = new Image();
                        img.onload = () => {
                          const canvas = document.createElement('canvas');
                          const MAX_WIDTH = 600;
                          const MAX_HEIGHT = 900;
                          let width = img.width;
                          let height = img.height;
                          if (width > height) {
                            if (width > MAX_WIDTH) {
                              height *= MAX_WIDTH / width;
                              width = MAX_WIDTH;
                            }
                          } else {
                            if (height > MAX_HEIGHT) {
                              width *= MAX_HEIGHT / height;
                              height = MAX_HEIGHT;
                            }
                          }
                          canvas.width = width;
                          canvas.height = height;
                          const ctx = canvas.getContext('2d');
                          ctx.drawImage(img, 0, 0, width, height);
                          const resizedBase64 = canvas.toDataURL('image/jpeg', 0.8);
                          setImagePreview(resizedBase64);
                          setFormData(prev => ({ ...prev, imageUrl: resizedBase64 }));
                        };
                        img.src = event.target.result;
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Tier</label>
                  <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                    {['basic', 'premium'].map(tier => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, tier }))}
                        className={cn(
                          "flex-1 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all",
                          formData.tier === tier
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-500 hover:text-slate-700"
                        )}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Category</label>
                  <select
                    value={formData.category}
                    className="w-full bg-slate-100 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 font-bold text-slate-900 text-[11px] appearance-none"
                    onChange={(e) => {
                        const val = e.target.value;
                        setFormData(prev => ({ ...prev, category: val }));
                    }}
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Publishing Status</label>
                <div className="flex gap-1 bg-slate-100 p-1 rounded-xl">
                  {['published', 'unpublished'].map(status => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, status }))}
                      className={cn(
                        "flex-1 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all",
                        formData.status === status
                          ? (status === 'published' ? "bg-white text-emerald-800 shadow-sm" : "bg-white text-rose-600 shadow-sm")
                          : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={14} className="text-emerald-600" />
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Required Authorizations</span>
                </div>
                <div className="space-y-6">
                  <AuthorizationSection
                    authGroups={authGroups}
                    authApps={authApps}
                    requiredAuths={formData.requiredAuths}
                    onChange={handleRequiredAuthsChange}
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Details & Configuration */}
            <div className="col-span-full lg:col-span-8 space-y-3">
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-1.5">
                  {/* <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Agent Name</label> */}
                  <input
                    required
                    placeholder="Agent Name e.g. Sales Prospector"
                    value={formData.name}
                    className="w-full border-b border-slate-100 py-2 focus:outline-none focus:border-emerald-600 transition-colors font-bold text-slate-900 text-lg"
                    onChange={(e) => {
                      const newName = e.target.value;
                      setFormData(prev => {
                          const newId = isEdit ? prev.id : (prev.id === prev.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') ? newName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') : prev.id);
                          return {
                            ...prev,
                            name: newName,
                            id: newId
                          };
                      });
                    }}
                  />
                </div>

                {!isEdit && (
                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Agent ID (Unique Slug)</label>
                    <input
                      required
                      placeholder="unique-slug"
                      value={formData.id}
                      className="w-full border-b border-slate-100 py-2 focus:outline-none focus:border-emerald-600 transition-colors font-mono text-xs text-slate-500 bg-slate-50 px-2 rounded-t-lg"
                      onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({ ...prev, id: val }));
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                {/* <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Description</label> */}
                <textarea
                  rows={2}
                  placeholder="Briefly state agent capabilities..."
                  value={formData.description}
                  className="w-full border-b border-slate-100 focus:outline-none focus:border-emerald-600 transition-colors font-medium text-slate-600 text-sm resize-none"
                  onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => ({ ...prev, description: val }));
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">Release Status / Coming Soon Label (Optional)</label>
                <input
                  placeholder="e.g. Coming Soon, Releasing this Friday, Releasing Summer '26 (Leave empty if live)"
                  value={formData.releaseStatus || ''}
                  className="w-full border-b border-slate-100 py-2 focus:outline-none focus:border-emerald-600 transition-colors font-medium text-slate-700 text-sm"
                  onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => ({ ...prev, releaseStatus: val }));
                  }}
                />
              </div>



              <DynamicActionsSection
                actions={formData.customActions}
                onAdd={addCustomAction}
                onUpdate={updateCustomAction}
                onRemove={removeCustomAction}
              />

              <ConfigFieldsSection
                fields={formData.configFields}
                onAdd={addConfigField}
                onUpdate={updateConfigField}
                onRemove={removeConfigField}
              />

              <InstructionsSection
                value={formData.instructions}
                onChange={handleInstructionsChange}
                isExpanded={isExpanded}
                onToggleExpand={React.useCallback(() => setIsExpanded(prev => !prev), [])}
              />

              {isExpanded && (
                <div 
                  className="fixed inset-0 bg-slate-900/80 z-[55] animate-in fade-in duration-200" 
                  onClick={() => setIsExpanded(false)} 
                />
              )}
            </div>
          </div>


        </form>

        <footer className="px-8 py-4 bg-slate-50 flex items-center justify-end gap-4 border-t border-slate-100 shrink-0">
          <button onClick={onClose} className="text-sm font-bold text-slate-400 uppercase tracking-widest">Cancel</button>
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="px-4 py-3 bg-emerald-800 text-white font-bold rounded-xl hover:bg-emerald-900 transition-all shadow-xl shadow-emerald-800/20 disabled:opacity-70"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : (isEdit ? 'Apply Configuration' : 'Deploy Agent')}
          </button>
        </footer>
      </div>
    </div>
  );
}
