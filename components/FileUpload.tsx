import React, { useCallback, useState } from 'react';
import { UploadIcon } from './icons/UploadIcon';
import { FileTextIcon } from './icons/FileTextIcon';
import { Loader } from './Loader';

interface FileUploadProps {
  onFileSelect: (file: File) => void;
  fileName: string | null;
  disabled: boolean;
  isParsing: boolean;
}

export const FileUpload: React.FC<FileUploadProps> = ({ onFileSelect, fileName, disabled, isParsing }) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onFileSelect(e.target.files[0]);
    }
  };

  const finalDisabled = disabled || isParsing;

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!finalDisabled) setIsDragging(true);
  }, [finalDisabled]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (!finalDisabled && e.dataTransfer.files && e.dataTransfer.files[0]) {
      onFileSelect(e.dataTransfer.files[0]);
    }
  }, [finalDisabled, onFileSelect]);

  const baseClasses = "flex flex-col items-center justify-center w-full h-48 border-2 border-dashed rounded-lg cursor-pointer transition-colors duration-300";
  const stateClasses = isDragging 
    ? "border-sky-400 bg-sky-200/50" 
    : "border-slate-300 bg-white/50 hover:bg-slate-50";
  const disabledClasses = finalDisabled ? "opacity-50 cursor-not-allowed" : "";

  return (
    <div>
      <label
        htmlFor="dropzone-file"
        className={`${baseClasses} ${stateClasses} ${disabledClasses}`}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <div className="flex flex-col items-center justify-center pt-5 pb-6">
          {isParsing ? (
            <>
              <Loader />
              <p className="mt-2 text-sm text-slate-500">Đang phân tích tệp...</p>
            </>
          ) : (
            <>
              <UploadIcon className="w-10 h-10 mb-3 text-slate-400" />
              <p className="mb-2 text-sm text-slate-500">
                <span className="font-semibold text-sky-500">Nhấp để tải lên</span> hoặc kéo và thả
              </p>
              <p className="text-xs text-slate-400">Hỗ trợ các tệp PDF, DOCX, DOC, .txt và hình ảnh</p>
            </>
          )}
        </div>
        <input id="dropzone-file" type="file" className="hidden" accept=".txt,.pdf,.docx,.doc,image/*" onChange={handleFileChange} disabled={finalDisabled} />
      </label>
      {fileName && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm bg-sky-200/50 p-3 rounded-lg">
          <FileTextIcon className="w-5 h-5 text-slate-500" />
          <span className="font-medium text-slate-700">{fileName}</span>
        </div>
      )}
    </div>
  );
};