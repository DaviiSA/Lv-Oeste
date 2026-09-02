
import React, { useState, useMemo } from 'react';
import { Material, MaterialRequest, StockMovement } from '../types';
import { Search, Plus, Minus, CheckCircle, XCircle, Download, Database, ClipboardList, Loader2, History, ArrowUpRight, ArrowDownLeft, AlertCircle, BarChart2, Clock, Filter } from 'lucide-react';
import { exportToExcel, syncToGoogleSheets } from '../services/dataService';
import StatsChart from './StatsChart';

interface AdminPanelProps {
  materials: Material[];
  requests: MaterialRequest[];
  others: MaterialRequest[];
  movements: StockMovement[];
  onUpdateStock: (id: string, newStock: number) => void;
  onUpdateRequestStatus: (requestId: string, status: 'Atendido' | 'Cancelado', isOther?: boolean) => void;
}

const AdminPanel: React.FC<AdminPanelProps> = ({ materials, requests, others, movements, onUpdateStock, onUpdateRequestStatus }) => {
  const [activeTab, setActiveTab] = useState<'stock' | 'requests' | 'history' | 'dashboard'>('dashboard');
  const [requestSubTab, setRequestSubTab] = useState<'vtr' | 'others'>('vtr');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'Pendente' | 'Atendido' | 'Cancelado'>('todos');
  const [searchTerm, setSearchTerm] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const filteredMaterials = useMemo(() => materials.filter(m => 
    m.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    m.code.includes(searchTerm)
  ), [materials, searchTerm]);

  const currentRequests = requestSubTab === 'vtr' ? requests : others;

  const pendingCount = useMemo(() => currentRequests.filter(r => r.status === 'Pendente').length, [currentRequests]);
  const attendedCount = useMemo(() => currentRequests.filter(r => r.status === 'Atendido').length, [currentRequests]);
  const cancelledCount = useMemo(() => currentRequests.filter(r => r.status === 'Cancelado').length, [currentRequests]);

  const filteredRequests = useMemo(() => {
    let list = currentRequests;
    if (statusFilter !== 'todos') {
      list = list.filter(r => r.status === statusFilter);
    }
    if (!searchTerm) return list;
    const term = searchTerm.toLowerCase();
    return list.filter(r => {
      const vtrMatch = r.vtr.toLowerCase().includes(term);
      const idMatch = r.id.toLowerCase().includes(term);
      const itemMatch = r.items.some(i => {
        const mat = materials.find(m => m.id === i.materialId);
        return mat?.name.toLowerCase().includes(term) || mat?.code.includes(term);
      });
      return vtrMatch || idMatch || itemMatch;
    });
  }, [currentRequests, statusFilter, searchTerm, materials]);

  const filteredMovements = useMemo(() => {
    const sorted = [...movements].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    if (!searchTerm) return sorted;
    
    return sorted.filter(m => {
      const mat = materials.find(mat => mat.id === m.materialId);
      return mat?.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
             mat?.code.includes(searchTerm) ||
             m.reason.toLowerCase().includes(searchTerm.toLowerCase());
    });
  }, [movements, materials, searchTerm]);

  const handleExportStock = () => exportToExcel(materials, 'estoque_lv_leste');
  
  const handleExportRequests = () => {
    const targetRequests = requestSubTab === 'vtr' ? requests : others;
    const flatten = targetRequests.map(r => ({
      ID: r.id,
      Data: new Date(r.timestamp).toLocaleString(),
      [requestSubTab === 'vtr' ? 'VTR' : 'Destino']: r.vtr,
      Status: r.status,
      Itens: r.items.map(i => {
        const mat = materials.find(m => m.id === i.materialId);
        return `${mat?.name || 'Item ('+i.materialId+')'} [${i.quantity}]`;
      }).join('; ')
    }));
    exportToExcel(flatten, `pedidos_${requestSubTab === 'vtr' ? 'viaturas' : 'outros'}_lv_leste`);
  };

  const handleExportHistory = () => {
    const flatten = movements.map(m => {
      const mat = materials.find(mat => mat.id === m.materialId);
      return {
        ID: m.id,
        Data: new Date(m.timestamp).toLocaleString(),
        Código: mat?.code || '',
        Material: mat?.name || 'Material Removido',
        Tipo: m.type,
        Quantidade: m.quantity,
        Motivo: m.reason
      };
    });
    exportToExcel(flatten, 'historico_movimentacoes_lv_leste');
  };

  const handleSync = async () => {
    setIsBusy(true);
    const success = await syncToGoogleSheets({ materials, requests, others, movements });
    setIsBusy(false);
    if (success) alert('Dados sincronizados com a planilha Google!');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Tab Selector & Actions */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-white p-4 rounded-2xl shadow-sm border border-gray-100">
        <div className="flex p-1 bg-gray-100 rounded-xl w-full sm:w-auto overflow-x-auto no-scrollbar">
          <button onClick={() => {setActiveTab('dashboard'); setSearchTerm('');}} className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'dashboard' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-500'}`}>Indicadores</button>
          <button onClick={() => {setActiveTab('stock'); setSearchTerm('');}} className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'stock' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-500'}`}>Estoque</button>
          <button onClick={() => {setActiveTab('requests'); setSearchTerm('');}} className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'requests' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-500'}`}>Pedidos ({requests.length + others.length})</button>
          <button onClick={() => {setActiveTab('history'); setSearchTerm('');}} className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${activeTab === 'history' ? 'bg-white shadow-sm text-blue-700' : 'text-gray-500'}`}>Histórico</button>
        </div>
        
        <div className="flex gap-2 w-full sm:w-auto">
          <button disabled={isBusy} onClick={handleSync} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-50 text-blue-600 rounded-xl text-xs font-bold hover:bg-blue-100 uppercase transition-all">
            {isBusy ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />} Sincronizar
          </button>
          <button onClick={activeTab === 'stock' ? handleExportStock : activeTab === 'requests' ? handleExportRequests : handleExportHistory} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-green-50 text-green-600 rounded-xl text-xs font-bold hover:bg-green-100 uppercase transition-all">
            <Download size={14} /> Excel
          </button>
        </div>
      </div>

      {/* Request Sub-Tab & Status Filters */}
      {activeTab === 'requests' && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-gray-100 shadow-sm">
          {/* Sub-tab Viaturas / Outros */}
          <div className="flex p-1 bg-gray-100/80 rounded-xl gap-1 w-full md:w-auto">
            <button 
              onClick={() => setRequestSubTab('vtr')} 
              className={`flex-1 md:flex-none px-5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${requestSubTab === 'vtr' ? 'bg-orange-600 text-white shadow-md' : 'text-gray-500 hover:text-gray-800'}`}
            >
              Viaturas ({requests.length})
            </button>
            <button 
              onClick={() => setRequestSubTab('others')} 
              className={`flex-1 md:flex-none px-5 py-2 rounded-lg text-xs font-bold uppercase transition-all whitespace-nowrap ${requestSubTab === 'others' ? 'bg-purple-600 text-white shadow-md' : 'text-gray-500 hover:text-gray-800'}`}
            >
              Outros ({others.length})
            </button>
          </div>

          {/* Status Filter Badges */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setStatusFilter('todos')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                statusFilter === 'todos' 
                  ? 'bg-gray-800 text-white shadow-sm' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <span>Todos</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/20 font-mono">{currentRequests.length}</span>
            </button>

            <button
              onClick={() => setStatusFilter('Pendente')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border ${
                statusFilter === 'Pendente'
                  ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                  : 'bg-amber-50 text-amber-700 border-amber-200/80 hover:bg-amber-100'
              }`}
            >
              <Clock size={13} />
              <span>Pendente</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${statusFilter === 'Pendente' ? 'bg-white/20' : 'bg-amber-200/60 text-amber-900'}`}>
                {pendingCount}
              </span>
            </button>

            <button
              onClick={() => setStatusFilter('Atendido')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border ${
                statusFilter === 'Atendido'
                  ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100'
              }`}
            >
              <CheckCircle size={13} />
              <span>Atendido</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${statusFilter === 'Atendido' ? 'bg-white/20' : 'bg-emerald-200/60 text-emerald-900'}`}>
                {attendedCount}
              </span>
            </button>

            <button
              onClick={() => setStatusFilter('Cancelado')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border ${
                statusFilter === 'Cancelado'
                  ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                  : 'bg-rose-50 text-rose-700 border-rose-200/80 hover:bg-rose-100'
              }`}
            >
              <XCircle size={13} />
              <span>Cancelado</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${statusFilter === 'Cancelado' ? 'bg-white/20' : 'bg-rose-200/60 text-rose-900'}`}>
                {cancelledCount}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Dashboard Tab */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <StatsChart materials={materials} requests={requests} others={others} movements={movements} />
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
               <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Pedidos Totais</p>
               <p className="text-2xl font-black text-gray-800">{requests.length + others.length}</p>
            </div>
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
               <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Itens em Estoque</p>
               <p className="text-2xl font-black text-gray-800">{materials.reduce((acc, m) => acc + m.stock, 0)}</p>
            </div>
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
               <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Movimentações</p>
               <p className="text-2xl font-black text-gray-800">{movements.length}</p>
            </div>
          </div>
        </div>
      )}

      {/* Search Input */}
      {activeTab !== 'dashboard' && (
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              placeholder={activeTab === 'stock' ? "Pesquisar material..." : activeTab === 'requests' ? "Buscar por " + (requestSubTab === 'vtr' ? "VTR" : "destino") + " ou item..." : "Filtrar histórico por material ou motivo..."}
              className="w-full pl-10 pr-4 py-3 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-blue-500 text-sm"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Stock Tab */}
      {activeTab === 'stock' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar max-h-[60vh] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-400 font-bold uppercase text-[10px] tracking-widest sticky top-0 z-10">
                <tr><th className="px-6 py-4">Cód</th><th className="px-6 py-4">Material</th><th className="px-6 py-4">Saldo</th><th className="px-6 py-4 text-center">Gestão</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredMaterials.map((item, idx) => (
                  <tr key={item.id ? `${item.id}-${idx}` : `mat-${idx}`} className="hover:bg-blue-50/20 transition-colors">
                    <td className="px-6 py-4 font-mono text-[10px] text-gray-400">{item.code}</td>
                    <td className="px-6 py-4 font-semibold text-gray-800">{item.name}</td>
                    <td className="px-6 py-4"><span className={`inline-flex items-center justify-center min-w-[32px] px-2 py-1 rounded-full text-[10px] font-black ${item.stock > 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{item.stock}</span></td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center">
                        <input 
                          key={`${item.id}-${item.stock}`}
                          type="number"
                          min="0"
                          defaultValue={item.stock}
                          onBlur={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val) && val !== item.stock) {
                              onUpdateStock(item.id, val);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          className="w-24 px-3 py-1.5 text-center bg-gray-50 border border-gray-100 rounded-xl focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-bold text-sm transition-all"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Requests Tab */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          {filteredRequests.length === 0 ? (
            <div className="bg-white p-16 text-center rounded-2xl border-2 border-dashed border-gray-200">
              <ClipboardList className="mx-auto text-gray-200 mb-4" size={56} />
              <p className="text-gray-400 font-black uppercase text-xs tracking-widest">
                {currentRequests.length === 0 ? "Nenhum pedido registrado" : "Nenhum pedido encontrado para o filtro selecionado"}
              </p>
            </div>
          ) : (
            filteredRequests.slice().reverse().map((req, idx) => (
              <div key={req.id ? `${req.id}-${idx}` : `req-${idx}`} className={`bg-white p-6 rounded-2xl shadow-sm border-2 transition-all animate-in slide-in-from-bottom-2 ${req.status === 'Pendente' ? (requestSubTab === 'vtr' ? 'border-orange-100 bg-orange-50/10' : 'border-purple-100 bg-purple-50/10') : 'border-gray-100'}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                  <div className="flex items-start gap-4">
                    <div className={`${req.status === 'Pendente' ? (requestSubTab === 'vtr' ? 'bg-orange-600 shadow-orange-100' : 'bg-purple-600 shadow-purple-100') : req.status === 'Atendido' ? 'bg-emerald-600 shadow-emerald-100' : 'bg-rose-500 shadow-rose-100'} text-white p-3 rounded-2xl shadow-lg transition-colors`}><ClipboardList size={20} /></div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] font-black ${requestSubTab === 'vtr' ? 'text-orange-600 bg-orange-50' : 'text-purple-600 bg-purple-50'} px-2.5 py-1 rounded uppercase truncate max-w-[150px]`}>{requestSubTab === 'vtr' ? 'VTR ' + req.vtr : req.vtr}</span>
                        <span className="text-[10px] text-gray-300 font-mono">#{req.id.slice(-5)}</span>
                      </div>
                      <p className="text-[10px] text-gray-500 font-bold uppercase tracking-tight">{new Date(req.timestamp).toLocaleString()}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {/* Badge de Status Colorida e Destacada */}
                    {req.status === 'Pendente' && (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200/80 shadow-xs">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                        <Clock size={13} className="text-amber-600" />
                        Pendente
                      </span>
                    )}

                    {req.status === 'Atendido' && (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200/80 shadow-xs">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                        <CheckCircle size={13} className="text-emerald-600" />
                        Atendido
                      </span>
                    )}

                    {req.status === 'Cancelado' && (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200/80 shadow-xs">
                        <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                        <XCircle size={13} className="text-rose-600" />
                        Cancelado
                      </span>
                    )}
                    
                    {req.status === 'Pendente' && (
                      <div className="flex gap-2">
                        <button 
                          title="Confirmar Atendimento"
                          onClick={() => onUpdateRequestStatus(req.id, 'Atendido', requestSubTab === 'others')} 
                          className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500 text-white rounded-xl shadow-lg shadow-emerald-100 hover:bg-emerald-600 transition-all active:scale-95 text-[10px] font-bold uppercase"
                        >
                          <CheckCircle size={14} /> Atender
                        </button>
                        <button 
                          title="Cancelar e Devolver Saldo"
                          onClick={() => onUpdateRequestStatus(req.id, 'Cancelado', requestSubTab === 'others')} 
                          className="flex items-center gap-1.5 px-3 py-2 bg-rose-500 text-white rounded-xl shadow-lg shadow-rose-100 hover:bg-rose-600 transition-all active:scale-95 text-[10px] font-bold uppercase"
                        >
                          <XCircle size={14} /> Cancelar
                        </button>
                      </div>
                    )}
                    
                    {req.status === 'Atendido' && (
                       <button 
                        title="Estornar Atendimento"
                        onClick={() => {
                          if(confirm("Deseja realmente cancelar este atendimento e devolver os itens ao estoque?")) {
                            onUpdateRequestStatus(req.id, 'Cancelado', requestSubTab === 'others');
                          }
                        }} 
                        className="p-2 text-gray-300 hover:text-red-500 transition-colors"
                      >
                        <XCircle size={18} />
                      </button>
                    )}
                  </div>
                </div>
                
                {req.status === 'Pendente' && (
                  <div className={`flex items-center gap-2 ${requestSubTab === 'vtr' ? 'text-orange-600 bg-orange-50 border-orange-100' : 'text-purple-600 bg-purple-50 border-purple-100'} px-4 py-2 rounded-xl mb-3 border text-[10px] font-bold`}>
                    <AlertCircle size={14} /> 
                    <span>SOLICITAÇÃO AGUARDANDO CONFERÊNCIA. O SALDO FOI RESERVADO.</span>
                  </div>
                )}

                <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 space-y-3">
                  {req.items.map((item, idx) => {
                    const material = materials.find(m => m.id === item.materialId);
                    return (
                      <div key={idx} className="flex justify-between items-center text-xs">
                        <span className="text-gray-700 font-bold line-clamp-1 flex-1 mr-4">{material?.name || `Item ${item.materialId}`}</span>
                        <div className="flex items-center gap-3">
                           <span className="text-[9px] text-gray-400 font-mono">{material?.code || item.materialId}</span>
                           <span className="bg-white px-2.5 py-1 rounded-lg border border-gray-200 font-black text-gray-900 shadow-sm">x{item.quantity}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* History Tab */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar max-h-[60vh] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-400 font-bold uppercase text-[10px] tracking-widest sticky top-0 z-10">
                <tr>
                  <th className="px-6 py-4">Data/Hora</th>
                  <th className="px-6 py-4">Material</th>
                  <th className="px-6 py-4">Mov</th>
                  <th className="px-6 py-4">Qtd</th>
                  <th className="px-6 py-4">Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-400 italic">Nenhum histórico encontrado.</td>
                  </tr>
                ) : (
                  filteredMovements.map((mov, idx) => {
                    const mat = materials.find(m => m.id === mov.materialId);
                    return (
                      <tr key={mov.id ? `${mov.id}-${idx}` : `mov-${idx}`} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-[10px] font-bold text-gray-800">{new Date(mov.timestamp).toLocaleDateString()}</div>
                          <div className="text-[9px] text-gray-400 font-mono">{new Date(mov.timestamp).toLocaleTimeString()}</div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-xs font-bold text-gray-800 line-clamp-1">{mat?.name || 'Material Removido'}</div>
                          <div className="text-[9px] text-gray-400 font-mono uppercase">{mat?.code}</div>
                        </td>
                        <td className="px-6 py-4">
                          {mov.type === 'Entrada' ? (
                            <div className="flex items-center gap-1 text-green-600 font-black text-[10px] uppercase">
                              <ArrowDownLeft size={14} /> Entrada
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-red-600 font-black text-[10px] uppercase">
                              <ArrowUpRight size={14} /> Saída
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`font-black text-xs ${mov.type === 'Entrada' ? 'text-green-700' : 'text-red-700'}`}>
                            {mov.type === 'Entrada' ? '+' : '-'}{mov.quantity}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-[10px] bg-gray-100 text-gray-500 px-2 py-1 rounded-md font-bold uppercase tracking-tight">{mov.reason}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPanel;
