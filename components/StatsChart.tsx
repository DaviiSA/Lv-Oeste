import React, { useState, useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Material, MaterialRequest, RequestedItem, StockMovement } from '../types';
import { Calendar, TrendingUp, AlertTriangle, FileText, Search, ShieldCheck, PackageCheck, Activity, ArrowUpRight, CheckCircle } from 'lucide-react';

interface StatsChartProps {
  materials: Material[];
  requests: MaterialRequest[];
  others: MaterialRequest[];
  movements?: StockMovement[];
}

export const StatsChart: React.FC<StatsChartProps> = ({ materials, requests, others, movements = [] }) => {
  const [timePeriod, setTimePeriod] = useState<'7d' | '15d' | '30d' | 'all'>('7d');
  const [includePending, setIncludePending] = useState<boolean>(true);
  const [auditSearch, setAuditSearch] = useState<string>('');

  // 1. Filtrar requisições pelo período selecionado
  const filteredRequests = useMemo(() => {
    const now = new Date();
    const allRequests = [...requests, ...others];

    return allRequests.filter(req => {
      // Filtrar por status
      if (!includePending && req.status !== 'Atendido') {
        return false;
      }
      if (req.status === 'Cancelado') {
        return false;
      }

      if (timePeriod === 'all') return true;

      const reqDate = new Date(req.timestamp);
      const diffTime = Math.abs(now.getTime() - reqDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (timePeriod === '7d') return diffDays <= 7;
      if (timePeriod === '15d') return diffDays <= 15;
      if (timePeriod === '30d') return diffDays <= 30;

      return true;
    });
  }, [requests, others, timePeriod, includePending]);

  // 2. Agrupar saídas por Material para a Tabela e Gráfico
  const materialAuditData = useMemo(() => {
    const map = new Map<string, {
      id: string;
      code: string;
      name: string;
      totalOut: number;
      orderCount: number;
      destinations: Record<string, number>;
      currentStock: number;
    }>();

    filteredRequests.forEach(req => {
      const dest = req.vtr || 'Sem Destino';
      req.items.forEach((item: RequestedItem) => {
        const mat = materials.find(m => m.id === item.materialId);
        const code = mat ? mat.code : item.materialId;
        const name = mat ? mat.name : `Material (${item.materialId})`;
        const stock = mat ? mat.stock : 0;

        const existing = map.get(item.materialId) || {
          id: item.materialId,
          code,
          name,
          totalOut: 0,
          orderCount: 0,
          destinations: {},
          currentStock: stock
        };

        existing.totalOut += item.quantity;
        existing.orderCount += 1;
        existing.destinations[dest] = (existing.destinations[dest] || 0) + item.quantity;

        map.set(item.materialId, existing);
      });
    });

    const list = Array.from(map.values()).sort((a, b) => b.totalOut - a.totalOut);
    return list;
  }, [filteredRequests, materials]);

  // 3. Filtrar pesquisa na tabela de auditoria
  const filteredAuditList = useMemo(() => {
    if (!auditSearch.trim()) return materialAuditData;
    const q = auditSearch.toLowerCase();
    return materialAuditData.filter(item => 
      item.name.toLowerCase().includes(q) || 
      item.code.toLowerCase().includes(q)
    );
  }, [materialAuditData, auditSearch]);

  // 4. Dados para o Gráfico de Barras dos Top 10
  const top10ChartData = useMemo(() => {
    return materialAuditData.slice(0, 10).map(item => ({
      name: item.name,
      shortName: item.name.length > 18 ? item.name.substring(0, 18) + '...' : item.name,
      code: item.code,
      quantity: item.totalOut,
    }));
  }, [materialAuditData]);

  // 5. Agrupar saídas por dia da semana (Segunda a Domingo)
  const dailyDistribution = useMemo(() => {
    const daysMap: Record<string, number> = {
      'Seg': 0, 'Ter': 0, 'Qua': 0, 'Qui': 0, 'Sex': 0, 'Sáb': 0, 'Dom': 0
    };

    const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

    filteredRequests.forEach(req => {
      const d = new Date(req.timestamp);
      const dayName = dayLabels[d.getDay()];
      const totalQtyInReq = req.items.reduce((acc, i) => acc + i.quantity, 0);
      daysMap[dayName] = (daysMap[dayName] || 0) + totalQtyInReq;
    });

    return [
      { day: 'Segunda', short: 'Seg', quantidade: daysMap['Seg'] || 0 },
      { day: 'Terça', short: 'Ter', quantidade: daysMap['Ter'] || 0 },
      { day: 'Quarta', short: 'Qua', quantidade: daysMap['Qua'] || 0 },
      { day: 'Quinta', short: 'Qui', quantidade: daysMap['Qui'] || 0 },
      { day: 'Sexta', short: 'Sex', quantidade: daysMap['Sex'] || 0 },
      { day: 'Sábado', short: 'Sáb', quantidade: daysMap['Sáb'] || 0 },
      { day: 'Domingo', short: 'Dom', quantidade: daysMap['Dom'] || 0 },
    ];
  }, [filteredRequests]);

  // 6. Indicadores Resumidos (KPIs)
  const totalItemsWithdrawn = useMemo(() => {
    return materialAuditData.reduce((acc, item) => acc + item.totalOut, 0);
  }, [materialAuditData]);

  const topMaterial = materialAuditData[0];

  const criticalStockItems = useMemo(() => {
    // Materiais onde a saída no período foi maior ou igual ao estoque restante atual
    return materialAuditData.filter(item => item.totalOut >= item.currentStock && item.currentStock > 0);
  }, [materialAuditData]);

  const COLORS = ['#2563EB', '#059669', '#D97706', '#DC2626', '#7C3AED', '#2563EB', '#0D9488', '#EA580C', '#4F46E5', '#0284C7'];

  return (
    <div className="space-y-6">
      {/* Header e Seleção de Período */}
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck className="text-blue-600" size={20} />
            <h2 className="text-base font-black text-gray-800 uppercase tracking-wide">
              Auditoria & Indicadores de Saída de Materiais
            </h2>
          </div>
          <p className="text-xs text-gray-500 font-medium">
            Acompanhe o volume exato de itens retirados do estoque e os destinos de maior demanda.
          </p>
        </div>

        {/* Filtros de Período */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex p-1 bg-gray-100 rounded-xl">
            <button
              onClick={() => setTimePeriod('7d')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                timePeriod === '7d' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Esta Semana (7d)
            </button>
            <button
              onClick={() => setTimePeriod('15d')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                timePeriod === '15d' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              15 dias
            </button>
            <button
              onClick={() => setTimePeriod('30d')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                timePeriod === '30d' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Mês (30d)
            </button>
            <button
              onClick={() => setTimePeriod('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                timePeriod === 'all' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Tudo
            </button>
          </div>

          <button
            onClick={() => setIncludePending(!includePending)}
            title="Incluir/Excluir pedidos pendentes na auditoria"
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              includePending
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-gray-50 text-gray-500 border-gray-200'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${includePending ? 'bg-amber-500' : 'bg-gray-400'}`}></span>
            {includePending ? 'Com Reservados (Pendentes)' : 'Apenas Atendidos'}
          </button>
        </div>
      </div>

      {/* Cards de Resumo e KPIs Auditáveis */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Retirado */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Total de Saídas</p>
            <p className="text-2xl font-black text-blue-600">{totalItemsWithdrawn} <span className="text-xs text-gray-400 font-normal">unidades</span></p>
            <p className="text-[10px] text-gray-400 font-semibold mt-1">
              Em {filteredRequests.length} solicitações ({timePeriod === '7d' ? 'na semana' : timePeriod === '15d' ? 'em 15 dias' : timePeriod === '30d' ? 'no mês' : 'total'})
            </p>
          </div>
          <div className="bg-blue-50 text-blue-600 p-3 rounded-2xl">
            <TrendingUp size={24} />
          </div>
        </div>

        {/* Card 2: Campeão de Saídas */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between">
          <div className="overflow-hidden pr-2">
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Mais Retirado</p>
            <p className="text-sm font-black text-gray-800 truncate" title={topMaterial?.name || 'Nenhum'}>
              {topMaterial ? topMaterial.name : 'Nenhum'}
            </p>
            <p className="text-xs font-extrabold text-emerald-600 mt-0.5">
              {topMaterial ? `${topMaterial.totalOut} un (${topMaterial.orderCount} pedidos)` : '0 un'}
            </p>
          </div>
          <div className="bg-emerald-50 text-emerald-600 p-3 rounded-2xl shrink-0">
            <PackageCheck size={24} />
          </div>
        </div>

        {/* Card 3: Distribuição Diária */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Média Diária</p>
            <p className="text-2xl font-black text-purple-600">
              {timePeriod === '7d' ? Math.round(totalItemsWithdrawn / 7) : Math.round(totalItemsWithdrawn / 30)}
              <span className="text-xs text-gray-400 font-normal"> un/dia</span>
            </p>
            <p className="text-[10px] text-gray-400 font-semibold mt-1">Estimativa de consumo</p>
          </div>
          <div className="bg-purple-50 text-purple-600 p-3 rounded-2xl">
            <Activity size={24} />
          </div>
        </div>

        {/* Card 4: Alerta de Reposição */}
        <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Itens em Atenção</p>
            <p className={`text-2xl font-black ${criticalStockItems.length > 0 ? 'text-amber-600' : 'text-gray-700'}`}>
              {criticalStockItems.length} <span className="text-xs text-gray-400 font-normal">materiais</span>
            </p>
            <p className="text-[10px] text-gray-400 font-semibold mt-1">Saída no período ≥ Saldo atual</p>
          </div>
          <div className={`p-3 rounded-2xl ${criticalStockItems.length > 0 ? 'bg-amber-50 text-amber-600' : 'bg-gray-100 text-gray-400'}`}>
            <AlertTriangle size={24} />
          </div>
        </div>
      </div>

      {/* Seção de Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Gráfico 1: Top 10 Materiais com Maior Saída */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-sm font-black text-gray-800 uppercase tracking-wider">Top 10 Materiais com Maior Saída</h3>
              <p className="text-[10px] text-gray-400 font-bold uppercase">
                {timePeriod === '7d' ? 'Período: Esta semana (últimos 7 dias)' : timePeriod === '15d' ? 'Período: Últimos 15 dias' : timePeriod === '30d' ? 'Período: Últimos 30 dias' : 'Todo o Histórico'}
              </p>
            </div>
            <span className="text-[10px] bg-blue-50 text-blue-700 font-bold px-2.5 py-1 rounded-full uppercase">
              {top10ChartData.length} itens listados
            </span>
          </div>

          {top10ChartData.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-center p-8 border-2 border-dashed border-gray-100 rounded-xl">
              <p className="text-gray-400 text-xs font-bold uppercase tracking-wider">Nenhum registro de saída encontrado para este período</p>
            </div>
          ) : (
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={top10ChartData}
                  layout="vertical"
                  margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
                  <XAxis type="number" hide />
                  <YAxis 
                    dataKey="shortName" 
                    type="category" 
                    width={130}
                    tick={{ fontSize: 10, fontWeight: 700, fill: '#4B5563' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip 
                    cursor={{ fill: '#f9fafb' }}
                    contentStyle={{ 
                      borderRadius: '12px', 
                      border: 'none', 
                      boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
                      fontSize: '12px',
                      fontWeight: 'bold'
                    }}
                    formatter={(value: any) => [`${value} unidades`, 'Quantidade de Saída']}
                  />
                  <Bar 
                    dataKey="quantity" 
                    radius={[0, 6, 6, 0]}
                    barSize={20}
                  >
                    {top10ChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Gráfico 2: Distribuição por Dia da Semana */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Calendar className="text-purple-600" size={18} />
              <h3 className="text-sm font-black text-gray-800 uppercase tracking-wider">Demanda por Dia da Semana</h3>
            </div>
            <p className="text-[10px] text-gray-400 font-bold uppercase mb-6">Volume total de peças por dia</p>

            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyDistribution} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                  <XAxis dataKey="short" tick={{ fontSize: 10, fontWeight: 700, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#9CA3AF' }} axisLine={false} tickLine={false} />
                  <Tooltip 
                    cursor={{ fill: '#f3f4f6' }}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', fontSize: '11px', fontWeight: 'bold' }}
                    formatter={(value: any) => [`${value} un`, 'Saídas no dia']}
                  />
                  <Bar dataKey="quantidade" fill="#8B5CF6" radius={[6, 6, 0, 0]} barSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-purple-50 p-3 rounded-xl border border-purple-100 text-[10px] text-purple-800 font-medium mt-4">
            💡 Utilizado para planejamento de reposição semanal do almoxarifado.
          </div>
        </div>
      </div>

      {/* Tabela de Auditoria Detalhada de Saídas (Item por Item) */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="text-gray-700" size={18} />
              <h3 className="text-sm font-black text-gray-800 uppercase tracking-wider">
                Relatório Auditável de Saída por Item
              </h3>
            </div>
            <p className="text-[10px] text-gray-400 font-bold uppercase mt-0.5">
              Ranking detalhado de consumo individual e principais destinos no período selecionado
            </p>
          </div>

          {/* Campo de Busca de Auditoria */}
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
            <input
              type="text"
              placeholder="Buscar por código ou nome..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 text-xs font-medium outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar max-h-[500px]">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-400 font-bold uppercase text-[10px] tracking-widest sticky top-0 z-10 border-b border-gray-100">
              <tr>
                <th className="px-6 py-3.5">Cód</th>
                <th className="px-6 py-3.5">Material</th>
                <th className="px-6 py-3.5 text-center">Saída no Período</th>
                <th className="px-6 py-3.5 text-center">Nº de Pedidos</th>
                <th className="px-6 py-3.5">Principais Destinos / VTRs</th>
                <th className="px-6 py-3.5 text-center">Estoque Atual</th>
                <th className="px-6 py-3.5 text-center">Status Auditado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredAuditList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-400 italic">
                    Nenhum registro de saída encontrado no período para esta busca.
                  </td>
                </tr>
              ) : (
                filteredAuditList.map((item, index) => {
                  // Destinos mais frequentes
                  const topDests = Object.entries(item.destinations)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3)
                    .map(([dest, qty]) => `${dest} (${qty}un)`)
                    .join(', ');

                  const isHighOutRatio = item.totalOut >= item.currentStock && item.currentStock > 0;
                  const isZeroStock = item.currentStock === 0;

                  return (
                    <tr key={item.id} className="hover:bg-blue-50/20 transition-colors">
                      <td className="px-6 py-3.5 font-mono text-[10px] text-gray-500 font-bold">
                        {item.code}
                      </td>
                      <td className="px-6 py-3.5 font-bold text-gray-800">
                        {item.name}
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span className="inline-flex items-center gap-1 font-black text-xs text-blue-700 bg-blue-50 px-3 py-1 rounded-full border border-blue-100">
                          <ArrowUpRight size={12} />
                          {item.totalOut}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-center font-bold text-gray-600">
                        {item.orderCount} {item.orderCount === 1 ? 'pedido' : 'pedidos'}
                      </td>
                      <td className="px-6 py-3.5 text-gray-600 font-medium text-[11px]">
                        {topDests || '-'}
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span className={`inline-flex items-center justify-center min-w-[36px] px-2.5 py-1 rounded-full text-xs font-black ${
                          isZeroStock 
                            ? 'bg-rose-100 text-rose-700' 
                            : isHighOutRatio 
                            ? 'bg-amber-100 text-amber-800' 
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {item.currentStock}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        {isZeroStock ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            Sem Estoque
                          </span>
                        ) : isHighOutRatio ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            <AlertTriangle size={11} />
                            Atenção Reposição
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle size={11} />
                            Estoque Normal
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default StatsChart;
