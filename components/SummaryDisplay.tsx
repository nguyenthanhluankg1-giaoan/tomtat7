import React, { useState, useRef, useEffect } from 'react';
import { generateSpeech } from '../services/geminiService';
import { ClipboardIcon } from './icons/ClipboardIcon';
import { CheckIcon } from './icons/CheckIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { StopCircleIcon } from './icons/StopCircleIcon';
import { Loader } from './Loader';
import { VOICE_OPTIONS } from '../constants';

// Audio decoding functions based on Gemini API guidelines
function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

// Hàm chia nhỏ văn bản thông minh để tối ưu tốc độ phát
function splitTextIntoChunks(text: string): string[] {
  // Chuẩn hóa khoảng trắng
  const normalizedText = text.replace(/\s+/g, ' ').trim();
  
  // Tách câu dựa trên dấu câu (. ! ? ; xuống dòng)
  const regex = /[^.!?;\n]+([.!?;\n]+|$)/g;
  const sentences = normalizedText.match(regex) || [normalizedText];
  
  const chunks: string[] = [];
  
  if (sentences.length === 0) return [];

  // CHIẾN LƯỢC TỐI ƯU TỐC ĐỘ (Time-To-First-Byte):
  // 1. Chunk đầu tiên: Chỉ lấy 1 câu duy nhất.
  //    Mục đích: File audio cực nhẹ, tải về và phát ngay lập tức (giảm độ trễ start).
  chunks.push(sentences[0].trim());

  // 2. Các chunk sau: Gom nhóm khoảng 500 ký tự.
  //    Mục đích: Giảm số lượng request API, tối ưu băng thông cho các đoạn dài.
  let currentChunk = '';
  const TARGET_CHUNK_SIZE = 500;

  for (let i = 1; i < sentences.length; i++) {
    const sentence = sentences[i];
    
    // Nếu cộng thêm câu này mà vượt quá target thì ngắt chunk cũ
    if ((currentChunk.length + sentence.length > TARGET_CHUNK_SIZE) && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      currentChunk = sentence;
    } else {
      currentChunk += sentence;
    }
  }
  
  // Đẩy nốt phần còn dư
  if (currentChunk.trim().length > 0) {
    chunks.push(currentChunk.trim());
  }
  
  return chunks;
}

interface SummaryDisplayProps {
  summary: string;
  apiKey: string | null;
  onApiKeyError: () => void;
}

export const SummaryDisplay: React.FC<SummaryDisplayProps> = ({ summary, apiKey, onApiKeyError }) => {
  const [copied, setCopied] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false); // Trạng thái loading của chunk hiện tại
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [playProgress, setPlayProgress] = useState<string>(''); // Hiển thị tiến độ đoạn đọc
  
  // Audio Settings
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [volume, setVolume] = useState<number>(1); // 0 to 1

  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  
  // Quản lý Streaming/Buffering
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioCacheRef = useRef<Map<number, Promise<AudioBuffer>>>(new Map());

  // Clean up audio resources when component unmounts or summary changes
  useEffect(() => {
    return () => {
      stopPlayback();
      if (audioContextRef.current?.state !== 'closed') {
         audioContextRef.current?.close();
      }
    };
  }, [summary]);

  // Update volume in real-time
  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = volume;
    }
  }, [volume]);

  const handleCopy = () => {
    navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const stopPlayback = () => {
    // Dừng source hiện tại
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch (e) { /* ignore if already stopped */ }
      audioSourceRef.current = null;
    }
    // Hủy các request đang chờ
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    // Reset state
    setIsPlaying(false);
    setIsGeneratingAudio(false);
    setPlayProgress('');
    audioCacheRef.current.clear();
  };

  const handleListen = async () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }

    if (!apiKey) {
      setAudioError("Không tìm thấy khóa API để tạo giọng nói.");
      return;
    }

    setAudioError(null);
    setIsPlaying(true);
    setPlayProgress('Đang tải...');
    
    // Tạo AbortController mới cho phiên nghe này
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;
    audioCacheRef.current.clear();

    try {
      // 1. Chia nhỏ văn bản
      const chunks = splitTextIntoChunks(summary);
      if (chunks.length === 0) throw new Error("Không có nội dung để đọc.");

      // Khởi tạo AudioContext nếu chưa có
      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      }
      const audioContext = audioContextRef.current;
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }

      // Khởi tạo GainNode
      if (!gainNodeRef.current) {
        const gainNode = audioContext.createGain();
        gainNode.gain.value = volume;
        gainNode.connect(audioContext.destination);
        gainNodeRef.current = gainNode;
      }

      // Hàm helper để fetch và decode audio (có cache)
      const fetchChunkAudio = (index: number): Promise<AudioBuffer> => {
        if (audioCacheRef.current.has(index)) {
          return audioCacheRef.current.get(index)!;
        }

        const promise = (async () => {
          const text = chunks[index];
          const base64Audio = await generateSpeech(text, apiKey, selectedVoice);
          if (signal.aborted) throw new Error("Aborted");
          const audioBytes = decode(base64Audio);
          return await decodeAudioData(audioBytes, audioContext, 24000, 1);
        })();

        audioCacheRef.current.set(index, promise);
        return promise;
      };

      // Bắt đầu tải đoạn 1 ngay lập tức
      fetchChunkAudio(0);
      
      // Preload các đoạn tiếp theo (Tăng buffer lên 3 đoạn để an toàn hơn)
      if (chunks.length > 1) fetchChunkAudio(1);
      if (chunks.length > 2) fetchChunkAudio(2);

      // Loop phát từng đoạn
      for (let i = 0; i < chunks.length; i++) {
        if (signal.aborted) break;
        
        setPlayProgress(`Đang đọc phần ${i + 1}/${chunks.length}`);
        
        // Hiển thị loading nếu chưa tải xong đoạn này
        setIsGeneratingAudio(true);
        const buffer = await fetchChunkAudio(i);
        setIsGeneratingAudio(false);

        if (signal.aborted) break;

        // Preload các đoạn xa hơn (Rolling buffer)
        // Luôn đảm bảo có sẵn 2 đoạn tiếp theo trong cache
        if (i + 1 < chunks.length) fetchChunkAudio(i + 1);
        if (i + 2 < chunks.length) fetchChunkAudio(i + 2);
        if (i + 3 < chunks.length) fetchChunkAudio(i + 3);

        // Phát audio
        await new Promise<void>((resolve) => {
          const source = audioContext.createBufferSource();
          source.buffer = buffer;
          source.connect(gainNodeRef.current!);
          
          source.onended = () => {
            resolve();
          };
          
          source.start();
          audioSourceRef.current = source;
        });
      }

      // Kết thúc playlist
      if (!signal.aborted) {
        setIsPlaying(false);
        setPlayProgress('');
      }

    } catch (err) {
      // Nếu là lỗi do người dùng bấm dừng (AbortError) hoặc "Aborted" tự ném ra thì bỏ qua
      if (abortControllerRef.current?.signal.aborted || (err instanceof Error && err.message === 'Aborted')) return;
      
      console.error(err);
      const errorMessage = err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.';
      if (errorMessage.toLowerCase().includes('api key')) {
        onApiKeyError();
      } else {
        setAudioError(errorMessage);
      }
      setIsPlaying(false);
      setIsGeneratingAudio(false);
    }
  };

  const formattedSummary = summary
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .split('\n')
    .map(line => line.trim())
    .map(line => {
      if (line.startsWith('* ') || line.startsWith('- ')) {
        return `<li>${line.substring(2)}</li>`;
      }
      return line ? `<p>${line}</p>` : '';
    })
    .join('')
    .replace(/<\/li><li>/g, '</li><li>') 
    .replace(/(<li>.*<\/li>)+/g, '<ul>$1</ul>');


  return (
    <div className="bg-white/60 p-6 rounded-2xl shadow-lg border border-slate-200 animate-fade-in max-h-[calc(100vh-10rem)] overflow-y-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-4">
        <h2 className="text-xl font-semibold text-sky-600">Tóm tắt của bạn</h2>
        
        {/* Audio Controls */}
        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-3 w-full md:w-auto">
          {/* Voice Selector */}
          <select
            value={selectedVoice}
            onChange={(e) => setSelectedVoice(e.target.value)}
            disabled={isPlaying}
            className="text-sm border-slate-300 rounded-md focus:ring-sky-500 focus:border-sky-500 py-1.5 pl-2 pr-8 bg-slate-50 text-slate-700 disabled:opacity-50"
            aria-label="Chọn giọng đọc"
          >
            {VOICE_OPTIONS.map((voice) => (
              <option key={voice.value} value={voice.value}>
                {voice.label}
              </option>
            ))}
          </select>

          {/* Volume Slider */}
          <div className="flex items-center gap-2 bg-slate-100 px-2 py-1 rounded-md">
             <span className="text-xs text-slate-500 font-medium">Vol</span>
             <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              className="w-20 h-2 bg-slate-300 rounded-lg appearance-none cursor-pointer accent-sky-500"
              aria-label="Âm lượng"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleListen}
              className={`flex items-center gap-2 px-3 py-1.5 text-sm text-white rounded-md shadow-sm transition-all duration-200 disabled:opacity-50 disabled:shadow-none min-w-[110px] justify-center ${
                isPlaying 
                ? 'bg-red-500 hover:bg-red-600' 
                : 'bg-gradient-to-r from-sky-500 to-blue-500 hover:from-sky-600 hover:to-blue-600'
              }`}
              aria-label={isPlaying ? "Dừng đọc" : "Nghe tóm tắt"}
              title={isPlaying ? "Dừng đọc" : "Nghe tóm tắt"}
            >
              {isGeneratingAudio ? (
                <>
                  <Loader />
                  <span>Đang tải...</span>
                </>
              ) : isPlaying ? (
                <>
                  <StopCircleIcon className="w-4 h-4" />
                  <span>Dừng</span>
                </>
              ) : (
                <>
                  <SpeakerIcon className="w-4 h-4" />
                  <span>Nghe</span>
                </>
              )}
            </button>
            <button
              onClick={handleCopy}
              className="flex items-center gap-2 px-3 py-1.5 text-sm bg-slate-200 hover:bg-slate-300 rounded-md transition-colors duration-200 text-slate-700 disabled:opacity-50"
              aria-label="Sao chép tóm tắt vào bộ nhớ tạm"
              title="Sao chép"
              disabled={copied}
            >
              {copied ? (
                <>
                  <CheckIcon className="w-4 h-4 text-green-500" />
                  <span className="text-green-600 hidden sm:inline">Đã chép</span>
                  <span className="text-green-600 sm:hidden">OK</span>
                </>
              ) : (
                <>
                  <ClipboardIcon className="w-4 h-4" />
                  <span className="hidden sm:inline">Sao chép</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
      
       {/* Play Progress Indicator */}
       {isPlaying && playProgress && (
          <div className="mb-3 text-xs font-medium text-sky-600 animate-pulse bg-sky-50 px-2 py-1 rounded inline-block">
             {playProgress}
          </div>
       )}

       {audioError && <p className="text-sm text-red-500 mb-4 bg-red-50 p-2 rounded border border-red-100">Lỗi âm thanh: {audioError}</p>}
       
      <div 
        className="summary-content text-slate-700 whitespace-pre-wrap"
        dangerouslySetInnerHTML={{ __html: formattedSummary }}
      >
      </div>
      <style>{`
        .animate-fade-in {
          animation: fadeIn 0.5s ease-in-out;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .summary-content > * + * {
            margin-top: 1rem;
        }
        .summary-content ul {
            list-style-type: disc;
            padding-left: 1.5rem;
        }
        .summary-content ul li {
            margin-bottom: 0.5rem;
        }
        .summary-content strong {
            font-weight: 600;
        }
      `}</style>
    </div>
  );
};