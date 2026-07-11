
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Layout from './components/Layout';
import AdminPanel from './components/AdminPanel';
import RequestForm from './components/RequestForm';
import { Material, MaterialRequest, View, RequestedItem, StockMovement } from './types';
import { 
  initializeMaterials, 
  saveMaterials, 
  getRequests, 
  saveRequests, 
  getOthers,
  saveOthers,
  getMovements,
  saveMovements,
  syncToGoogleSheets,
  fetchRemoteData 
} from './services/dataService';
import { ADMIN_PASSWORD } from './constants';
import { ShieldAlert, UserCheck, Lock, ArrowRight, Database, Loader2, RefreshCw, Clock } from 'lucide-react';

const App: React.FC = () => {
  const [view, setView] = useState<View>('Home');
  const [materials, setMaterials] = useState<Material[]>(() => initializeMaterials());
  const [requests, setRequests] = useState<MaterialRequest[]>(() => getRequests());
  const [others, setOthers] = useState<MaterialRequest[]>(() => getOthers());
  const [movements, setMovements] = useState<StockMovement[]>(() => getMovements());
  const [lastUpdate, setLastUpdate] = useState<string>(new Date().toLocaleTimeString());
  
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  
  const pendingSyncRef = useRef<boolean>(false);

  const loadGlobalData = useCallback(async (isManual = true) => {
    if (pendingSyncRef.current && !isManual) return;
    if (isManual) setIsSyncing(true);
    
    try {
      const remote = await fetchRemoteData();
      if (remote) {
        let updated = false;
        if (remote.materials && remote.materials.length > 0) {
          setMaterials(remote.materials);
          updated = true;
        }
        if (remote.requests) setRequests(remote.requests);
        if (remote.others) setOthers(remote.others);
        if (remote.movements) setMovements(remote.movements);
        
        setLastUpdate(new Date().toLocaleTimeString());
        if (isManual && updated) alert('Dados sincronizados com a nuvem!');
      } else if (isManual) {
        alert('Não foi possível buscar dados da nuvem. Verifique a conexão ou o script da planilha.');
      }
    } catch (e) {
      console.error("Erro no carregamento:", e);
      if (isManual) alert('Erro ao carregar dados. Tente novamente.');
    } finally {
      setIsSyncing(false);
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGlobalData(true);
    const interval = setInterval(() => loadGlobalData(false), 90000);
    return () => clearInterval(interval);
  }, [loadGlobalData]);

  const triggerSync = async (mats: Material[], reqs: MaterialRequest[], oths: MaterialRequest[], movs: StockMovement[]) => {
    setIsSyncing(true);
    pendingSyncRef.current = true;
    await syncToGoogleSheets({ materials: mats, requests: reqs, others: oths, movements: movs });
    setTimeout(() => {
      pendingSyncRef.current = false;
      loadGlobalData(false);
    }, 5000);
  };

  const handleUpdateStock = (id: string, newStock: number) => {
    const material = materials.find(m => m.id === id);
    if (!material) return;

    const diff = newStock - material.stock;
    if (diff === 0) return;

    // Gerar log de movimentação
    const newMovement: StockMovement = {
      id: `MOV-${Date.now()}-${id}`,
      materialId: id,
      type: diff > 0 ? 'Entrada' : 'Saída',
      quantity: Math.abs(diff),
      timestamp: new Date().toISOString(),
      reason: 'Ajuste Manual Administrativo'
    };

    const updatedMats = materials.map(m => m.id === id ? { ...m, stock: Math.max(0, newStock) } : m);
    const updatedMovs = [...movements, newMovement];

    setMaterials(updatedMats);
    setMovements(updatedMovs);
    saveMaterials(updatedMats);
    saveMovements(updatedMovs);
    triggerSync(updatedMats, requests, others, updatedMovs);
  };

  const handleAddRequest = async (vtr: string, items: RequestedItem[], isOther: boolean = false) => {
    // 1. Gerar movimentações de saída (Reserva imediata de estoque)
    const newMovements: StockMovement[] = items.map(item => ({
      id: `MOV-${Date.now()}-${item.materialId}`,
      materialId: item.materialId,
      type: 'Saída',
      quantity: item.quantity,
      timestamp: new Date().toISOString(),
      reason: `Reserva ${isOther ? 'OUTROS (' + vtr + ')' : 'VTR ' + vtr} (Pendente)`
    }));

    // 2. Abatimento local do estoque (Reserva)
    const updatedMaterials = materials.map(m => {
      const r = items.find(i => i.materialId === m.id);
      return r ? { ...m, stock: Math.max(0, m.stock - r.quantity) } : m;
    });

    // 3. Novo pedido inicia como PENDENTE
    const newRequest: MaterialRequest = {
      id: `${isOther ? 'OUT' : 'PED'}-${Date.now().toString(36).toUpperCase()}`,
      vtr,
      timestamp: new Date().toISOString(),
      items,
      status: 'Pendente'
    };
    
    let updatedRequests = [...requests];
    let updatedOthers = [...others];
    
    if (isOther) {
      updatedOthers = [...others, newRequest];
    } else {
      updatedRequests = [...requests, newRequest];
    }
    
    const updatedMovs = [...movements, ...newMovements];
    
    setMaterials(updatedMaterials);
    setRequests(updatedRequests);
    setOthers(updatedOthers);
    setMovements(updatedMovs);
    saveMaterials(updatedMaterials);
    saveRequests(updatedRequests);
    saveOthers(updatedOthers);
    saveMovements(updatedMovs);
    
    await triggerSync(updatedMaterials, updatedRequests, updatedOthers, updatedMovs);
    alert(`Solicitação ${isOther ? '(' + vtr + ')' : 'da VTR ' + vtr} enviada com sucesso! Aguarde a confirmação do administrativo.`);
  };

  const handleUpdateRequestStatus = (requestId: string, status: 'Atendido' | 'Cancelado', isOther: boolean = false) => {
    let currentMaterials = [...materials];
    let currentMovements = [...movements];

    const updateRequestList = (list: MaterialRequest[]) => list.map(req => {
      if (req.id === requestId) {
        if (status === 'Atendido' && req.status === 'Pendente') {
          // Apenas atualiza o motivo do log para confirmar o atendimento
          currentMovements.push({
            id: `MOV-CONF-${Date.now()}-${req.id}`,
            materialId: req.items[0]?.materialId || '', // Log genérico de confirmação
            type: 'Saída',
            quantity: 0,
            timestamp: new Date().toISOString(),
            reason: `Atendimento Confirmado ${isOther ? 'OUTROS (' + req.vtr + ')' : 'VTR ' + req.vtr}`
          });
        }
        
        if (status === 'Cancelado' && req.status !== 'Cancelado') {
          // Devolver itens ao estoque gera log de entrada (Estorno)
          req.items.forEach(item => {
            const mIdx = currentMaterials.findIndex(m => m.id === item.materialId);
            if (mIdx !== -1) {
              currentMaterials[mIdx] = { ...currentMaterials[mIdx], stock: currentMaterials[mIdx].stock + item.quantity };
              currentMovements.push({
                id: `MOV-RECON-${Date.now()}-${item.materialId}`,
                materialId: item.materialId,
                type: 'Entrada',
                quantity: item.quantity,
                timestamp: new Date().toISOString(),
                reason: `Cancelamento/Estorno Pedido ${isOther ? 'OUTROS (' + req.vtr + ')' : 'VTR ' + req.vtr}`
              });
            }
          });
        }
        return { ...req, status };
      }
      return req;
    });

    let updatedRequests = [...requests];
    let updatedOthers = [...others];

    if (isOther) {
      updatedOthers = updateRequestList(others);
    } else {
      updatedRequests = updateRequestList(requests);
    }
    
    setMaterials(currentMaterials);
    setRequests(updatedRequests);
    setOthers(updatedOthers);
    setMovements(currentMovements);
    saveMaterials(currentMaterials);
    saveRequests(updatedRequests);
    saveOthers(updatedOthers);
    saveMovements(currentMovements);
    triggerSync(currentMaterials, updatedRequests, updatedOthers, currentMovements);
  };

  const handleAdminAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (passInput === ADMIN_PASSWORD) {
      setIsAdminAuthenticated(true);
      setPassInput('');
    } else {
      alert('Senha incorreta!');
    }
  };

  if (isLoading && materials.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50">
        <Loader2 size={48} className="text-blue-600 animate-spin mb-4" />
        <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">Sincronizando DCMD...</p>
      </div>
    );
  }

  return (
    <Layout currentView={view} onNavigate={(v) => {
      setView(v);
      if (v !== 'Admin') setIsAdminAuthenticated(false);
    }}>
      {view === 'Home' && (
        <div className="flex flex-col gap-8 items-center justify-center min-h-[60vh] animate-in fade-in zoom-in">
          <div className="text-center space-y-2">
             <h2 className="text-3xl font-extrabold text-gray-800 tracking-tight">Linha Viva Oeste</h2>
             <p className="text-gray-500 text-sm font-medium">Controle de Materiais • DCMD</p>
             <div className="mt-4 flex flex-col items-center gap-2">
               <button 
                 onClick={() => loadGlobalData(true)}
                 disabled={isSyncing}
                 className={`inline-flex items-center gap-2 text-[10px] font-bold px-5 py-2.5 rounded-full uppercase tracking-widest transition-all ${
                   isSyncing ? 'bg-blue-600 text-white animate-pulse' : 'text-blue-600 bg-blue-50 hover:bg-blue-100 shadow-sm'
                 }`}
               >
                 <RefreshCw size={12} className={isSyncing ? 'animate-spin' : ''} />
                 {isSyncing ? 'Sincronizando...' : 'Atualizar Dados'}
               </button>
               <span className="text-[9px] text-gray-400 font-bold uppercase flex items-center gap-1">
                 <Clock size={10} /> Atualizado às {lastUpdate}
               </span>
             </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 w-full max-w-2xl">
            <button onClick={() => setView('Admin')} className="group p-8 bg-white rounded-3xl shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all border-2 border-transparent hover:border-blue-100 flex flex-col items-center text-center gap-4">
              <div className="p-5 rounded-2xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors"><ShieldAlert size={48} /></div>
              <h3 className="text-xl font-bold text-gray-800">Administrador</h3>
              <ArrowRight className="mt-2 text-blue-600 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </button>
            <button onClick={() => setView('Request')} className="group p-8 bg-white rounded-3xl shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all border-2 border-transparent hover:border-orange-100 flex flex-col items-center text-center gap-4">
              <div className="p-5 rounded-2xl bg-orange-50 text-orange-600 group-hover:bg-orange-600 group-hover:text-white transition-colors"><UserCheck size={48} /></div>
              <h3 className="text-xl font-bold text-gray-800">Solicitação</h3>
              <ArrowRight className="mt-2 text-orange-600 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </button>
            <button onClick={() => setView('OtherRequest')} className="group p-8 bg-white rounded-3xl shadow-xl hover:shadow-2xl hover:-translate-y-1 transition-all border-2 border-transparent hover:border-purple-100 flex flex-col items-center text-center gap-4">
              <div className="p-5 rounded-2xl bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white transition-colors"><Database size={48} /></div>
              <h3 className="text-xl font-bold text-gray-800">Outros</h3>
              <ArrowRight className="mt-2 text-purple-600 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
            </button>
          </div>
        </div>
      )}

      {view === 'Admin' && (
        !isAdminAuthenticated ? (
          <div className="max-w-md mx-auto mt-12 px-4">
            <div className="bg-white p-8 rounded-3xl shadow-2xl border border-gray-100 text-center">
              <div className="inline-flex p-4 rounded-2xl bg-blue-50 text-blue-600 mb-6"><Lock size={32} /></div>
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Painel de Controle</h2>
              <form onSubmit={handleAdminAuth} className="space-y-4">
                <input autoFocus type="password" placeholder="Senha DCMD" className="w-full px-5 py-4 bg-gray-50 border-2 border-gray-100 rounded-2xl focus:border-blue-500 text-center text-lg font-bold" value={passInput} onChange={(e) => setPassInput(e.target.value)} />
                <button type="submit" className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-lg hover:bg-blue-700 transition-all">Entrar</button>
              </form>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between px-6">
               <div className="flex items-center gap-2 text-blue-600 font-bold text-[10px] uppercase tracking-wider">
                  {isSyncing ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
                  {isSyncing ? 'Sincronizando...' : 'Nuvem Conectada'}
               </div>
               <div className="text-[10px] text-gray-400 font-bold uppercase">Última leitura: {lastUpdate}</div>
            </div>
            <AdminPanel 
              materials={materials} 
              requests={requests} 
              others={others}
              movements={movements}
              onUpdateStock={handleUpdateStock}
              onUpdateRequestStatus={handleUpdateRequestStatus}
            />
          </div>
        )
      )}

      {view === 'Request' && (
        <RequestForm 
          materials={materials.map(m => ({ ...m, availableStock: m.stock }))} 
          onSubmit={handleAddRequest} 
        />
      )}

      {view === 'OtherRequest' && (
        <RequestForm 
          materials={materials.map(m => ({ ...m, availableStock: m.stock }))} 
          onSubmit={(dest, items) => handleAddRequest(dest, items, true)}
          mode="others"
        />
      )}
    </Layout>
  );
};

export default App;
