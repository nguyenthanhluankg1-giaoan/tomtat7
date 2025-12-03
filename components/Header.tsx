import React from 'react';
import { BrainCircuitIcon } from './icons/BrainCircuitIcon';
import { RefreshIcon } from './icons/RefreshIcon';
import { KeyIcon } from './icons/KeyIcon';

interface HeaderProps {
  onReset: () => void;
  onChangeApiKey: () => void;
  hasApiKey: boolean;
}

export const Header: React.FC<HeaderProps> = ({ onReset, onChangeApiKey, hasApiKey }) => {
  return (
    <header className="bg-sky-100/60 backdrop-blur-sm sticky top-0 z-10 border-b border-sky-200">
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-center relative">
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-3">
              <BrainCircuitIcon className="w-8 h-8 text-sky-500" />
              <h1 className="text-3xl font-bold text-red-600 tracking-tight">
                TÓM TẮT VĂN BẢN
              </h1>
            </div>
            <h2 className="text-[16pt] font-medium text-blue-600 mt-1 max-w-2xl">
              Trợ lý AI tóm tắt nội dung văn bản bằng giọng nói - Mr_Luân - Zalo: 0987.881.443
            </h2>
          </div>
          
          <div className="absolute right-0 flex items-center gap-2 md:gap-4 h-[40px]">
             {hasApiKey && (
               <button
                 onClick={onChangeApiKey}
                 className="flex items-center gap-1.5 p-2 rounded-full text-slate-500 hover:bg-sky-200 hover:text-sky-800 transition-colors duration-200"
                 aria-label="Đổi khóa API"
                 title="Đổi khóa API"
               >
                 <KeyIcon className="w-5 h-5" />
                 <span className="text-sm font-medium pr-2 hidden sm:inline">Đổi khóa API</span>
               </button>
            )}
            <button
              onClick={onReset}
              className="p-2 rounded-full text-slate-500 hover:bg-sky-200 hover:text-sky-800 transition-colors duration-200"
              aria-label="Làm mới ứng dụng"
              title="Bắt đầu lại"
            >
              <RefreshIcon className="w-5 h-5" />
            </button>
          </div>

        </div>
      </div>
    </header>
  );
};