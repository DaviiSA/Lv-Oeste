
import React, { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Material, MaterialRequest, RequestedItem } from '../types';

interface StatsChartProps {
  materials: Material[];
  requests: MaterialRequest[];
  others: MaterialRequest[];
}

const StatsChart: React.FC<StatsChartProps> = ({ materials, requests, others }) => {
  const chartData = useMemo(() => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const allRequests = [...requests, ...others];
    const recentRequests = allRequests.filter(req => new Date(req.timestamp) >= thirtyDaysAgo);

    const materialCounts: Record<string, number> = {};

    recentRequests.forEach(req => {
      req.items.forEach((item: RequestedItem) => {
        materialCounts[item.materialId] = (materialCounts[item.materialId] || 0) + item.quantity;
      });
    });

    const data = Object.entries(materialCounts).map(([id, count]) => {
      const material = materials.find(m => m.id === id);
      return {
        name: material ? material.name : 'Desconhecido',
        shortName: material ? (material.name.length > 15 ? material.name.substring(0, 15) + '...' : material.name) : '...',
        quantity: count,
      };
    });

    return data
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10);
  }, [materials, requests, others]);

  if (chartData.length === 0) {
    return (
      <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 text-center">
        <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">Sem dados suficientes para gerar gráfico (últimos 30 dias)</p>
      </div>
    );
  }

  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d', '#ffc658', '#8dd1e1', '#a4de6c', '#d0ed57'];

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
      <div className="mb-6">
        <h3 className="text-sm font-black text-gray-800 uppercase tracking-widest">Materiais Mais Requisitados</h3>
        <p className="text-[10px] text-gray-400 font-bold uppercase">Últimos 30 dias</p>
      </div>
      
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 5, right: 30, left: 40, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
            <XAxis type="number" hide />
            <YAxis 
              dataKey="shortName" 
              type="category" 
              width={100}
              tick={{ fontSize: 10, fontWeight: 700, fill: '#6B7280' }}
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
              formatter={(value: any) => [value, 'Quantidade']}
            />
            <Bar 
              dataKey="quantity" 
              radius={[0, 4, 4, 0]}
              barSize={20}
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default StatsChart;
