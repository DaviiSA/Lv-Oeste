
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
        const codeStr = String(m.code || '').trim();
        if (!codeStr || codeStr === 'undefined' || codeStr === 'null') return;
        materialsMap.set(codeStr, {
          id: codeStr,
          code: codeStr,
          name: String(m.name || 'Sem Descrição').trim(),
          stock: Math.max(0, Number(m.stock) || 0)
        });
      });
      result.materials = Array.from(materialsMap.values());
      if (result.materials.length > 0) {
        localStorage.setItem(STORAGE_KEYS.MATERIALS, JSON.stringify(result.materials));
      }
    }

    // 2. Solicitações (Viaturas)
    if (data.requests && Array.isArray(data.requests)) {
      result.requests = data.requests.map((r: any) => {
        let items: RequestedItem[] = [];
        try {
          if (r.details) {
            const detailsRaw = typeof r.details === 'string' ? JSON.parse(r.details) : r.details;
            items = Array.isArray(detailsRaw) ? detailsRaw : [];
          }
        } catch (e) {
          console.warn('Erro ao processar itens:', r.id);
        }
        return {
          id: String(r.id || `PED-${Date.now()}`),
          vtr: String(r.vtr || 'S/V'),
          timestamp: r.timestamp || new Date().toISOString(),
          status: (r.status || 'Pendente') as any,
          items: items
        };
      }).filter((r: any) => r.items.length > 0);
      localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(result.requests));
    }

    // 3. Outros (Pessoas, Departamentos, Empresas)
    if (data.others && Array.isArray(data.others)) {
      result.others = data.others.map((r: any) => {
        let items: RequestedItem[] = [];
        try {
          if (r.details) {
            const detailsRaw = typeof r.details === 'string' ? JSON.parse(r.details) : r.details;
            items = Array.isArray(detailsRaw) ? detailsRaw : [];
          }
        } catch (e) {
          console.warn('Erro ao processar itens outros:', r.id);
        }
        return {
          id: String(r.id || `OUT-${Date.now()}`),
          vtr: String(r.destination || r.vtr || 'S/D'),
          timestamp: r.timestamp || new Date().toISOString(),
          status: (r.status || 'Pendente') as any,
          items: items
        };
      }).filter((r: any) => r.items.length > 0);
      localStorage.setItem(STORAGE_KEYS.OTHERS, JSON.stringify(result.others));
    }

    // 4. Movimentações (Histórico)
    if (data.movements && Array.isArray(data.movements)) {
      result.movements = data.movements.map((m: any) => ({
        id: String(m.id),
        materialId: String(m.materialId),
        type: m.type as 'Entrada' | 'Saída',
        quantity: Number(m.quantity),
        timestamp: m.timestamp,
        reason: String(m.reason || '')
      }));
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
