import React, { useState, useCallback, useEffect } from 'react';
import * as pdfjs from 'pdfjs-dist';
// Fix: The `TextItem` type is not exported from the root of `pdfjs-dist`. It must be imported from its specific type definition path to resolve the module error.
import type { TextItem as PdfjsTextItem } from 'pdfjs-dist/types/src/display/api';
import mammoth from 'mammoth';
import { Header } from './components/Header';
import { FileUpload } from './components/FileUpload';
import { PasteText } from './components/PasteText';
import { SummaryOptions } from './components/SummaryOptions';
import { SummaryDisplay } from './components/SummaryDisplay';
import { Loader } from './components/Loader';
import { ErrorDisplay } from './components/ErrorDisplay';
import { summarizeText, extractTextFromImage, extractTextFromImageBase64 } from './services/geminiService';
import { SummaryLength, DocumentType } from './types';
import { SparklesIcon } from './components/icons/SparklesIcon';
import { UploadIcon } from './components/icons/UploadIcon';
import { ClipboardIcon } from './components/icons/ClipboardIcon';
import { BrainCircuitIcon } from './components/icons/BrainCircuitIcon';
import { ApiKeyModal } from './components/ApiKeyModal';

// Configure PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs`;

type Tab = 'upload' | 'paste';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('upload');
  const [originalText, setOriginalText] = useState<string>('');
  const [pastedText, setPastedText] = useState<string>('');
  const [summary, setSummary] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parsingStatus, setParsingStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [summaryLength, setSummaryLength] = useState<SummaryLength>(SummaryLength.MEDIUM);
  const [outputLanguage, setOutputLanguage] = useState<string>('Tiếng Việt');
  const [documentType, setDocumentType] = useState<DocumentType>(DocumentType.GENERAL);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [apiKeyError, setApiKeyError] = useState<string | null>(null);
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState<boolean>(false);

  // Effect to check for stored API key on mount
  useEffect(() => {
    const storedKey = localStorage.getItem('gemini-api-key');
    if (storedKey) {
      setApiKey(storedKey);
      setIsApiKeyModalOpen(false);
    } else {
      setIsApiKeyModalOpen(true);
    }
  }, []);

  const handleFileSelect = async (file: File) => {
    setError(null);
    setSummary('');
    setOriginalText('');
    setFileName(null);
    setActiveTab('upload');
    setParsingStatus('');

    const fileExtension = file.name.split('.').pop()?.toLowerCase();
    const imageExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    const documentExtensions = ['txt', 'pdf', 'docx', 'doc'];
    const supportedExtensions = [...imageExtensions, ...documentExtensions];

    if (!fileExtension || !supportedExtensions.includes(fileExtension)) {
      setError('Loại tệp không được hỗ trợ. Vui lòng tải lên tệp PDF, DOCX, DOC, .txt, hoặc hình ảnh (JPG, PNG).');
      return;
    }

    setIsParsing(true);
    try {
      setFileName(file.name);
      let extractedText = '';

      if (fileExtension === 'pdf') {
        extractedText = await extractTextFromPdf(file);
      } else if (fileExtension === 'docx') {
        setParsingStatus('Đang đọc tệp DOCX...');
        const arrayBuffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        extractedText = result.value;
      } else if (fileExtension === 'txt') {
         setParsingStatus('Đang đọc tệp tin...');
        extractedText = await file.text();
      } else if (imageExtensions.includes(fileExtension)) {
        if (!apiKey) {
           throw new Error("Cần có khóa API để xử lý hình ảnh.");
        }
        setParsingStatus('Đang phân tích hình ảnh (OCR)...');
        extractedText = await extractTextFromImage(file, apiKey);
      }

      if (!extractedText || extractedText.trim().length === 0) {
        throw new Error('Không tìm thấy văn bản nào trong tệp. Nếu đây là file scan, hãy đảm bảo ảnh rõ nét.');
      }

      setOriginalText(extractedText);
      setParsingStatus(''); 
    } catch (err) {
      console.error('File parsing error:', err);
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi khi đọc tệp.');
      setFileName(null);
    } finally {
      setIsParsing(false);
      setParsingStatus('');
    }
  };
  
  // Tối ưu hóa: Xử lý PDF song song (Batch processing)
  const extractTextFromPdf = async (file: File): Promise<string> => {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument(arrayBuffer);
    const pdf = await loadingTask.promise;
    
    const totalPages = pdf.numPages;
    const pageIndices = Array.from({ length: totalPages }, (_, i) => i + 1);
    
    // Kết quả tạm thời lưu vào mảng
    const results: string[] = new Array(totalPages).fill('');
    
    // Cấu hình Batch: Giảm xuống 1 để tránh lỗi 429 (Rate Limit) khi OCR nhiều trang liên tục
    // Mặc dù chậm hơn 1 chút nhưng đảm bảo không bị lỗi Resource Exhausted
    const BATCH_SIZE = 1; 

    // Hàm xử lý từng trang riêng biệt
    const processPage = async (pageNum: number) => {
        try {
            const page = await pdf.getPage(pageNum);
            
            // 1. Thử lấy text thuần trước (Rất nhanh)
            const textContent = await page.getTextContent();
            const textItems = textContent.items as PdfjsTextItem[];
            let pageText = textItems.map((item) => item.str).join(' ');

            // 2. Kiểm tra nếu là trang scan (ít chữ) -> Dùng OCR
            if (pageText.trim().length < 100) {
                if (apiKey) {
                    // Giảm scale từ 2.0 xuống 1.5 để tăng tốc độ render và giảm dung lượng ảnh upload
                    // 1.5 vẫn đủ nét cho hầu hết văn bản in
                    const viewport = page.getViewport({ scale: 1.5 }); 
                    const canvas = document.createElement('canvas');
                    const context = canvas.getContext('2d');
                    
                    if (context) {
                        canvas.height = viewport.height;
                        canvas.width = viewport.width;
                        
                        await page.render({ canvasContext: context, viewport: viewport }).promise;
                        
                        // JPEG quality 0.8 là đủ tốt, không cần PNG
                        const base64Data = canvas.toDataURL('image/jpeg', 0.8).split(',')[1]; 
                        
                        try {
                            const ocrText = await extractTextFromImageBase64(base64Data, apiKey);
                            if (ocrText && ocrText.length > pageText.length) {
                                pageText = ocrText;
                            }
                        } catch (err) {
                            console.warn(`OCR failed for page ${pageNum}, keeping original text.`);
                        }
                    }
                }
            }
            
            return { pageNum, text: `\n--- Trang ${pageNum} ---\n${pageText}\n` };
        } catch (error) {
            console.error(`Error processing page ${pageNum}`, error);
            return { pageNum, text: `\n--- Trang ${pageNum} (Lỗi đọc) ---\n` };
        }
    };

    // Vòng lặp xử lý theo batch
    for (let i = 0; i < pageIndices.length; i += BATCH_SIZE) {
        const batch = pageIndices.slice(i, i + BATCH_SIZE);
        const endPage = Math.min(i + BATCH_SIZE, totalPages);
        
        setParsingStatus(`Đang phân tích trang ${batch[0]}${endPage > batch[0] ? ` - ${endPage}` : ''} / ${totalPages}...`);
        
        // Chạy song song các trang trong batch hiện tại
        const batchResults = await Promise.all(batch.map(num => processPage(num)));
        
        // Gán kết quả vào đúng vị trí
        batchResults.forEach(res => {
            results[res.pageNum - 1] = res.text;
        });
    }

    return results.join('');
  };

  const handleSummarize = async () => {
    if (!apiKey) {
        setIsApiKeyModalOpen(true);
        return;
    }

    const textToSummarize = activeTab === 'upload' ? originalText : pastedText;

    if (!textToSummarize.trim()) {
      setError('Vui lòng tải lên tệp hoặc dán văn bản để tóm tắt.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setSummary('');

    try {
      const result = await summarizeText(textToSummarize, summaryLength, outputLanguage, documentType, apiKey);
      setSummary(result);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.';
      if (errorMessage.toLowerCase().includes('api key')) {
          setApiKeyError("Khóa API không hợp lệ hoặc đã hết hạn.");
          setIsApiKeyModalOpen(true);
      } else {
          setError(errorMessage);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setOriginalText('');
    setPastedText('');
    setSummary('');
    setError(null);
    setFileName(null);
    setParsingStatus('');
    setActiveTab('upload');
  };
  
  const handleApiKeySubmit = (key: string) => {
      setApiKey(key);
      localStorage.setItem('gemini-api-key', key);
      setIsApiKeyModalOpen(false);
      setApiKeyError(null);
  };
  
  const handleChangeApiKey = () => {
      setApiKeyError(null);
      setIsApiKeyModalOpen(true);
  }

  return (
    <div className="min-h-screen bg-sky-50 font-sans text-slate-800 pb-20 md:pb-0">
      <Header onReset={handleReset} onChangeApiKey={handleChangeApiKey} hasApiKey={!!apiKey} />

      <main className="container mx-auto px-4 py-8 max-w-5xl">
        
        {/* API Key Modal */}
        {isApiKeyModalOpen && (
            <ApiKeyModal 
                onApiKeySubmit={handleApiKeySubmit} 
                error={apiKeyError} 
                currentApiKey={apiKey}
                onCancel={() => setIsApiKeyModalOpen(false)}
            />
        )}

        <div className="bg-white rounded-2xl shadow-xl overflow-hidden border border-slate-200">
          
          {/* Tabs */}
          <div className="flex border-b border-slate-200">
            <button
              className={`flex-1 py-4 text-center font-medium transition-colors duration-200 flex items-center justify-center gap-2 ${
                activeTab === 'upload'
                  ? 'bg-sky-50 text-sky-600 border-b-2 border-sky-500'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
              }`}
              onClick={() => setActiveTab('upload')}
            >
              <UploadIcon className="w-5 h-5" />
              Tải lên tệp
            </button>
            <button
              className={`flex-1 py-4 text-center font-medium transition-colors duration-200 flex items-center justify-center gap-2 ${
                activeTab === 'paste'
                  ? 'bg-sky-50 text-sky-600 border-b-2 border-sky-500'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
              }`}
              onClick={() => setActiveTab('paste')}
            >
              <ClipboardIcon className="w-5 h-5" />
              Dán văn bản
            </button>
          </div>

          <div className="p-6 md:p-8 space-y-8">
            {/* Input Area */}
            <div className="animate-fade-in">
              {activeTab === 'upload' ? (
                <FileUpload 
                    onFileSelect={handleFileSelect} 
                    fileName={fileName} 
                    disabled={isLoading}
                    isParsing={isParsing}
                />
              ) : (
                <PasteText 
                    pastedText={pastedText} 
                    onTextChange={setPastedText} 
                    disabled={isLoading || isParsing}
                />
              )}
               {parsingStatus && (
                  <div className="mt-3 flex items-center justify-center gap-2 text-sky-600 animate-pulse">
                      <Loader />
                      <span className="text-sm font-medium">{parsingStatus}</span>
                  </div>
              )}
            </div>

            {/* Options */}
            <div className="bg-slate-50 p-6 rounded-xl border border-slate-200">
              <SummaryOptions
                summaryLength={summaryLength}
                setSummaryLength={setSummaryLength}
                outputLanguage={outputLanguage}
                setOutputLanguage={setOutputLanguage}
                documentType={documentType}
                setDocumentType={setDocumentType}
                disabled={isLoading || isParsing}
              />
            </div>

            {/* Error Message */}
            {error && <ErrorDisplay message={error} />}

            {/* Summary Output */}
            {summary && (
              <div id="summary-result" className="scroll-mt-20">
                <SummaryDisplay 
                    summary={summary} 
                    apiKey={apiKey}
                    onApiKeyError={() => {
                        setApiKeyError("Khóa API không hợp lệ. Vui lòng cập nhật.");
                        setIsApiKeyModalOpen(true);
                    }}
                />
              </div>
            )}
          </div>
          
           {/* Action Button - Sticky Footer on Mobile */}
            <div className="sticky bottom-0 left-0 right-0 p-4 bg-white/90 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)] z-20 md:relative md:bg-transparent md:border-none md:shadow-none md:p-6 md:pt-0">
               <button
                onClick={handleSummarize}
                disabled={isLoading || isParsing || (!originalText && !pastedText)}
                className="w-full py-4 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-bold rounded-xl shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-none flex items-center justify-center gap-2 text-lg"
              >
                {isLoading ? (
                  <>
                    <Loader />
                    <span>Đang tóm tắt...</span>
                  </>
                ) : (
                  <>
                    <SparklesIcon className="w-6 h-6" />
                    <span>Tóm tắt ngay</span>
                  </>
                )}
              </button>
            </div>
        </div>
      </main>
      
       <footer className="py-6 text-center text-slate-500 text-sm">
        <p>© {new Date().getFullYear()} Ứng dụng Tóm tắt Văn bản AI</p>
      </footer>
    </div>
  );
};

export default App;