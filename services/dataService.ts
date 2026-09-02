
import * as XLSX from 'xlsx';
import { Material, MaterialRequest, RequestedItem, StockMovement } from '../types';
import { RAW_MATERIALS as RAW_STRING, GOOGLE_SHEETS_WEBAPP_URL } from '../constants';

const STORAGE_KEYS = {
  MATERIALS: 'lv_leste_materials',
  REQUESTS: 'lv_leste_requests',
  OTHERS: 'lv_leste_others',
  MOVEMENTS: 'lv_leste_movements',
};

/**
 * Busca dados da planilha com timeout e proteção contra duplicidade
 */
export const fetchRemoteData = async (): Promise<{ 
  materials?: Material[], 
  requests?: MaterialRequest[],
  others?: MaterialRequest[],
  movements?: StockMovement[] 
} | null> => {
  const url = GOOGLE_SHEETS_WEBAPP_URL;
  if (!url) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${url}?t=${Date.now()}`, { 
      signal: controller.signal,
      cache: 'no-store'
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) throw new Error(`Erro HTTP: ${response.status}`);
    
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      console.error('Resposta da nuvem não é JSON:', text);
      return null;
    }

    const result: { materials?: Material[], requests?: MaterialRequest[], others?: MaterialRequest[], movements?: StockMovement[] } = {};

    // 1. Materiais - Sincronização Total
    if (data.materials && Array.isArray(data.materials)) {
      const materialsMap = new Map<string, Material>();
      data.materials.forEach((m: any) => {
        const codeStr = String(m.code || m.Code || m.codeStr || m.Codigo || m.codigo || m.id || m.ID || '').trim();
        if (!codeStr || codeStr === 'undefined' || codeStr === 'null') return;
        const nameStr = String(m.name || m.Name || m.nome || m.Nome || m.descricao || m.Descricao || 'Sem Descrição').trim();
        const stockVal = Math.max(0, Number(m.stock ?? m.Stock ?? m.estoque ?? m.Estoque) || 0);
        materialsMap.set(codeStr, {
          id: codeStr,
          code: codeStr,
          name: nameStr,
          stock: stockVal
        });
      });
      result.materials = Array.from(materialsMap.values());
      if (result.materials.length > 0) {
        localStorage.setItem(STORAGE_KEYS.MATERIALS, JSON.stringify(result.materials));
      }
    }

    // 2. Solicitações (Viaturas)
    if (data.requests && Array.isArray(data.requests)) {
      const seenReqIds = new Set<string>();
      result.requests = data.requests.map((r: any, idx: number) => {
        let items: RequestedItem[] = [];
        const detailsVal = r.details ?? r.Details ?? r.detalhes ?? r.Detalhes;
        try {
          if (detailsVal) {
            const detailsRaw = typeof detailsVal === 'string' ? JSON.parse(detailsVal) : detailsVal;
            items = Array.isArray(detailsRaw) ? detailsRaw : [];
          }
        } catch (e) {
          console.warn('Erro ao processar itens:', r.id || r.ID);
        }
        let rawId = String(r.id || r.ID || r.Id || '').trim();
        if (!rawId || seenReqIds.has(rawId)) {
          rawId = `PED-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        }
        seenReqIds.add(rawId);
        const vtrVal = String(r.vtr || r.VTR || r.destination || r.Destination || 'S/V').trim();
        const timeVal = r.timestamp || r.Timestamp || r.data || r.Data || r.date || r.Date || new Date().toISOString();
        const statusVal = (r.status || r.Status || 'Pendente') as any;

        return {
          id: rawId,
          vtr: vtrVal,
          timestamp: timeVal,
          status: statusVal,
          items: items
        };
      }).filter((r: any) => r.items.length > 0);
      localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(result.requests));
    }

    // 3. Outros (Pessoas, Departamentos, Empresas)
    if (data.others && Array.isArray(data.others)) {
      const seenOtherIds = new Set<string>();
      result.others = data.others.map((r: any, idx: number) => {
        let items: RequestedItem[] = [];
        const detailsVal = r.details ?? r.Details ?? r.detalhes ?? r.Detalhes;
        try {
          if (detailsVal) {
            const detailsRaw = typeof detailsVal === 'string' ? JSON.parse(detailsVal) : detailsVal;
            items = Array.isArray(detailsRaw) ? detailsRaw : [];
          }
        } catch (e) {
          console.warn('Erro ao processar itens outros:', r.id || r.ID);
        }
        let rawId = String(r.id || r.ID || r.Id || '').trim();
        if (!rawId || seenOtherIds.has(rawId)) {
          rawId = `OUT-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        }
        seenOtherIds.add(rawId);
        const destVal = String(r.destination || r.Destination || r.destino || r.Destino || r.vtr || r.VTR || 'S/D').trim();
        const timeVal = r.timestamp || r.Timestamp || r.data || r.Data || r.date || r.Date || new Date().toISOString();
        const statusVal = (r.status || r.Status || 'Pendente') as any;

        return {
          id: rawId,
          vtr: destVal,
          timestamp: timeVal,
          status: statusVal,
          items: items
        };
      }).filter((r: any) => r.items.length > 0);
      localStorage.setItem(STORAGE_KEYS.OTHERS, JSON.stringify(result.others));
    }

    // 4. Movimentações (Histórico)
    if (data.movements && Array.isArray(data.movements)) {
      const seenMovIds = new Set<string>();
      result.movements = data.movements.map((m: any, idx: number) => {
        let rawId = String(m.id || m.ID || m.Id || '').trim();
        if (!rawId || seenMovIds.has(rawId)) {
          rawId = `MOV-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        }
        seenMovIds.add(rawId);
        const matIdVal = String(m.materialId ?? m.MaterialID ?? m.material_id ?? m.MaterialId ?? '').trim();
        const typeVal = (m.type || m.Type || m.tipo || m.Tipo || 'Saída') as 'Entrada' | 'Saída';
        const qtyVal = Number(m.quantity ?? m.Quantity ?? m.quantidade ?? m.Quantidade) || 0;
        const timeVal = m.timestamp || m.Timestamp || m.data || m.Data || new Date().toISOString();
        const reasonVal = String(m.reason || m.Reason || m.motivo || m.Motivo || '');

        return {
          id: rawId,
          materialId: matIdVal,
          type: typeVal,
          quantity: qtyVal,
          timestamp: timeVal,
          reason: reasonVal
        };
      });
      localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(result.movements));
    }

    return result;
  } catch (error) {
    clearTimeout(timeoutId);
    console.error('Erro ao buscar dados remotos:', error);
    return null;
  }
};

export const initializeMaterials = (): Material[] => {
  const stored = localStorage.getItem(STORAGE_KEYS.MATERIALS);
  if (stored) {
    const parsed = JSON.parse(stored) as Material[];
    const map = new Map<string, Material>();
    parsed.forEach(m => { if(!map.has(m.code)) map.set(m.code, m); });
    return Array.from(map.values());
  }

  const materialsMap = new Map<string, Material>();
  RAW_STRING.split('\n').forEach((line) => {
    const parts = line.trim().split('\t');
    const code = parts[0]?.trim() || '';
    if (!code) return;

    if (!materialsMap.has(code)) {
      materialsMap.set(code, {
        id: code,
        code: code,
        name: parts.slice(1).join('\t')?.trim() || 'Material sem nome',
        stock: 0, 
      });
    }
  });

  return Array.from(materialsMap.values());
};

export const saveMaterials = (materials: Material[]) => localStorage.setItem(STORAGE_KEYS.MATERIALS, JSON.stringify(materials));
export const getRequests = (): MaterialRequest[] => JSON.parse(localStorage.getItem(STORAGE_KEYS.REQUESTS) || '[]');
export const saveRequests = (requests: MaterialRequest[]) => localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(requests));
export const getOthers = (): MaterialRequest[] => JSON.parse(localStorage.getItem(STORAGE_KEYS.OTHERS) || '[]');
export const saveOthers = (others: MaterialRequest[]) => localStorage.setItem(STORAGE_KEYS.OTHERS, JSON.stringify(others));
export const getMovements = (): StockMovement[] => JSON.parse(localStorage.getItem(STORAGE_KEYS.MOVEMENTS) || '[]');
export const saveMovements = (movements: StockMovement[]) => localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(movements));

export const exportToExcel = (data: any[], fileName: string) => {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  XLSX.writeFile(wb, `${fileName}.xlsx`);
};

export const syncToGoogleSheets = async (data: { 
  materials: Material[], 
  requests: MaterialRequest[], 
  others: MaterialRequest[],
  movements: StockMovement[] 
}) => {
  const url = GOOGLE_SHEETS_WEBAPP_URL;
  if (!url) return false;

  try {
    const payload = {
      action: 'sync',
      materials: data.materials.map(m => ({ code: m.code, name: m.name, stock: m.stock })),
      requests: data.requests.map(r => ({ id: r.id, vtr: r.vtr, timestamp: r.timestamp, status: r.status, details: JSON.stringify(r.items) })),
      others: data.others.map(o => ({ id: o.id, destination: o.vtr, timestamp: o.timestamp, status: o.status, details: JSON.stringify(o.items) })),
      movements: data.movements.map(m => ({ id: m.id, materialId: m.materialId, type: m.type, quantity: m.quantity, timestamp: m.timestamp, reason: m.reason }))
    };

    // Usando text/plain para evitar problemas de preflight CORS com o Google Apps Script
    await fetch(url, { 
      method: 'POST', 
      mode: 'no-cors', 
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload) 
    });
    
    console.log('Sincronização enviada para a nuvem');
    return true;
  } catch (error) {
    console.error('Erro na sincronização:', error);
    return false;
  }
};
