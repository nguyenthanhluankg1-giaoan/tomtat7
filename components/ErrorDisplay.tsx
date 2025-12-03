import React from 'react';
import { AlertTriangleIcon } from './icons/AlertTriangleIcon';

interface ErrorDisplayProps {
  message: string;
}

export const ErrorDisplay: React.FC<ErrorDisplayProps> = ({ message }) => {
  return (
    <div 
      className="bg-red-100 border border-red-300 text-red-800 px-4 py-3 rounded-lg relative flex items-center gap-3 animate-fade-in" 
      role="alert"
    >
      <AlertTriangleIcon className="w-5 h-5 text-red-500 flex-shrink-0" />
      <div>
        <strong className="font-bold">Lỗi: </strong>
        <span className="block sm:inline">{message}</span>
      </div>
      <style>{`
        .animate-fade-in {
          animation: fadeIn 0.5s ease-in-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
};