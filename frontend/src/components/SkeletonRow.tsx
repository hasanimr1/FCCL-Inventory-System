import React from 'react';

export const SkeletonRow: React.FC = () => {
  return (
    <tr className="animate-pulse">
      <td className="py-3.5 px-4"><div className="h-6 w-24 bg-slate-200 rounded"></div></td>
      <td className="py-3.5 px-4"><div className="h-4 w-32 bg-slate-200 rounded"></div></td>
      <td className="py-3.5 px-4"><div className="h-4 w-32 bg-slate-200 rounded"></div></td>
      <td className="py-3.5 px-4"><div className="h-4 w-20 bg-slate-200 rounded"></div></td>
      <td className="py-3.5 px-4"><div className="h-4 w-28 bg-slate-200 rounded"></div></td>
      <td className="py-3.5 px-4"><div className="h-6 w-16 bg-slate-200 rounded mx-auto"></div></td>
    </tr>
  );
};
