import React from 'react';

interface PasteTextProps {
  pastedText: string;
  onTextChange: (text: string) => void;
  disabled: boolean;
}

export const PasteText: React.FC<PasteTextProps> = ({ pastedText, onTextChange, disabled }) => {
  return (
    <div>
      <textarea
        value={pastedText}
        onChange={(e) => onTextChange(e.target.value)}
        disabled={disabled}
        placeholder="Dán văn bản của bạn vào đây để tóm tắt..."
        className="w-full h-48 p-4 bg-white border-2 border-slate-300 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors duration-300 text-slate-800 placeholder-slate-400 disabled:opacity-50 disabled:cursor-not-allowed"
        aria-label="Dán văn bản để tóm tắt"
      />
    </div>
  );
};