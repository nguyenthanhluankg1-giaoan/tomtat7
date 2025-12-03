import React, { useState } from 'react';
import { XIcon } from './icons/XIcon';

interface ApiKeyModalProps {
  onApiKeySubmit: (key: string) => void;
  error?: string | null;
  currentApiKey: string | null;
  onCancel: () => void;
}

export const ApiKeyModal: React.FC<ApiKeyModalProps> = ({ onApiKeySubmit, error, currentApiKey, onCancel }) => {
  const [apiKey, setApiKey] = useState('');
  const hasExistingKey = !!currentApiKey;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (apiKey.trim()) {
      onApiKeySubmit(apiKey.trim());
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex justify-center items-center z-50">
      <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full m-4 relative">
        {hasExistingKey && (
            <button 
                onClick={onCancel} 
                className="absolute top-4 right-4 p-1 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors" 
                aria-label="Đóng"
            >
                <XIcon className="w-5 h-5" />
            </button>
        )}
        <h2 className="text-2xl font-bold text-slate-800 mb-2">{hasExistingKey ? 'Đổi khóa API Gemini' : 'Nhập khóa API Gemini của bạn'}</h2>
        <p className="text-slate-600 mb-6">
          Để sử dụng ứng dụng này, bạn cần cung cấp khóa API Gemini của riêng mình. Bạn có thể tạo khóa miễn phí tại Google AI Studio.
        </p>
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label htmlFor="api-key" className="block text-sm font-medium text-slate-700 mb-2">
              Khóa API
            </label>
            <input
              id="api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="w-full px-4 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              placeholder={hasExistingKey ? 'Nhập khóa API mới' : '•••••••••••••••••••••••••••••••'}
              required
              aria-label="Gemini API Key Input"
            />
          </div>
          {error && <p className="text-sm text-red-500 mb-4" role="alert">{error}</p>}
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-sky-600 hover:underline mb-6 block"
          >
            Lấy khóa API của bạn ở đâu →
          </a>
          <button
            type="submit"
            className="w-full px-6 py-3 bg-sky-600 text-white font-bold rounded-lg shadow-md hover:bg-sky-500 disabled:bg-slate-400 transition-colors"
          >
            {hasExistingKey ? 'Cập nhật khóa' : 'Lưu khóa và tiếp tục'}
          </button>
        </form>
      </div>
    </div>
  );
};
