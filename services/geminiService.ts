import { GoogleGenAI, Modality } from "@google/genai";
import { SummaryLength, DocumentType } from "../types";
import { SUMMARY_LENGTH_PROMPT, DOCUMENT_TYPE_PROMPT } from "../constants";

// Helper function to convert File to GenerativePart
async function fileToGenerativePart(file: File) {
  const base64EncodedDataPromise = new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      // remove the `data:mime/type;base64,` prefix
      const base64 = (reader.result as string).split(',')[1];
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
}

// Utility function for exponential backoff retry
async function retryOperation<T>(
    operation: () => Promise<T>, 
    maxRetries: number = 3, 
    baseDelay: number = 1000
): Promise<T> {
    let lastError: any;
    
    for (let i = 0; i < maxRetries; i++) {
        try {
            return await operation();
        } catch (error: any) {
            lastError = error;
            const message = error.message || '';
            const isRateLimit = message.includes('429') || message.includes('quota') || message.includes('RESOURCE_EXHAUSTED');
            const isServerError = message.includes('500') || message.includes('Internal error') || message.includes('overloaded');

            // Retry on Rate Limit (429) or Server Error (500)
            if (isRateLimit || isServerError) {
                // If rate limit, wait significantly longer to reset quota bucket (e.g., 4s, 8s, 16s)
                // If server error, use standard backoff (1s, 2s, 4s)
                const delay = isRateLimit 
                    ? 4000 * Math.pow(2, i) 
                    : baseDelay * Math.pow(2, i);
                
                console.warn(`Attempt ${i + 1} failed with ${isRateLimit ? 'Rate Limit (429)' : 'Server Error'}. Retrying in ${delay}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            } else {
                // If it's a 4xx error (like invalid API key) or other non-retriable error, throw immediately
                throw error;
            }
        }
    }
    throw lastError;
}

export const extractTextFromImage = async (
  file: File,
  apiKey: string,
): Promise<string> => {
  const ai = new GoogleGenAI({ apiKey });
  const imagePart = await fileToGenerativePart(file);
  const prompt = "Đây là hình ảnh một văn bản. Hãy trích xuất toàn bộ nội dung chữ viết trong hình ảnh này. Chú ý các từ ngữ chính trị, hành chính tiếng Việt. Chỉ trả về nội dung văn bản, không thêm lời dẫn.";

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [imagePart, { text: prompt }] },
    });
    
    if (response && response.text) {
      return response.text;
    } else {
      throw new Error("Không thể trích xuất văn bản từ hình ảnh. Phản hồi của AI trống.");
    }
  } catch (error) {
    console.error("Error calling Gemini API for image extraction:", error);
    if (error instanceof Error && error.message.includes('API key not valid')) {
        throw new Error("Không thể trích xuất văn bản. Khóa API của bạn không hợp lệ. Vui lòng kiểm tra lại.");
    }
    throw new Error("Không thể trích xuất văn bản. Dịch vụ AI có thể tạm thời không khả dụng.");
  }
};

export const extractTextFromImageBase64 = async (
  base64Data: string,
  apiKey: string,
): Promise<string> => {
  const ai = new GoogleGenAI({ apiKey });
  const imagePart = {
    inlineData: { data: base64Data, mimeType: 'image/jpeg' },
  };
  // Prompt tối ưu cho việc OCR tài liệu scan
  const prompt = `
    Nhiệm vụ: Chuyển đổi hình ảnh tài liệu scan này thành văn bản (OCR).
    Yêu cầu:
    1. Trích xuất CHÍNH XÁC từng chữ, số liệu, ngày tháng.
    2. Tự động sửa lỗi chính tả thông thường do quá trình scan gây ra (ví dụ: 'l' thành '1', 'rn' thành 'm'...) dựa trên ngữ cảnh văn bản Tiếng Việt.
    3. Giữ nguyên cấu trúc các đề mục.
    4. Không thêm bất kỳ lời bình luận nào, chỉ trả về nội dung văn bản.
  `;

  try {
    // Tăng số lần retry lên 3 cho OCR để đối phó với rate limit
    const response = await retryOperation(async () => {
        return await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [imagePart, { text: prompt }] },
        });
    }, 3); 

    return response.text || "";
  } catch (error) {
    console.error("OCR Error:", error);
    return ""; // Return empty string on error to allow continuation
  }
};


export const summarizeText = async (
  text: string,
  length: SummaryLength,
  language: string,
  documentType: DocumentType,
  apiKey: string,
): Promise<string> => {
  const ai = new GoogleGenAI({ apiKey });
  const summaryLengthDescription = SUMMARY_LENGTH_PROMPT[length];
  const documentTypeInstruction = DOCUMENT_TYPE_PROMPT[documentType];
  
  const prompt = `
Bạn là một chuyên gia tóm tắt và phân tích văn bản, đặc biệt là các văn bản hành chính, chính trị và công tác Đảng.
Nhiệm vụ của bạn là cung cấp một bản tóm tắt rõ ràng, ngắn gọn và chính xác.

${documentTypeInstruction ? `
========================================
LƯU Ý ĐẶC BIỆT (LOẠI VĂN BẢN: ĐẢNG/CHÍNH TRỊ)
${documentTypeInstruction}
========================================
` : ''}

Vui lòng tuân thủ các hướng dẫn chung sau:
1.  **Độ dài tóm tắt:** Bản tóm tắt nên là ${summaryLengthDescription}.
2.  **Ngôn ngữ đầu ra:** Bản tóm tắt phải được viết bằng tiếng ${language}.
3.  **Nội dung:** Nắm bắt các ý chính, điểm chính và kết luận quan trọng của văn bản. Không bao gồm các chi tiết nhỏ.
4.  **Định dạng:** Sử dụng ngôn ngữ rõ ràng và đơn giản. Định dạng đầu ra để dễ đọc (sử dụng gạch đầu dòng, đoạn văn).
5.  **Xử lý lỗi OCR:** Văn bản đầu vào có thể được trích xuất từ file PDF scan nên có thể chứa lỗi ký tự. Hãy tự động luận giải ngữ cảnh để hiểu đúng nội dung gốc trước khi tóm tắt.

Đây là văn bản cần tóm tắt:
---
${text}
---
`;

  try {
    const response = await retryOperation(async () => {
        return await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });
    });
    
    if (response && response.text) {
      return response.text;
    } else {
      throw new Error("Phản hồi của AI trống hoặc không hợp lệ.");
    }
  } catch (error) {
    console.error("Error calling Gemini API:", error);
    throw new Error("Không thể tóm tắt văn bản. Vui lòng kiểm tra khóa API của bạn và thử lại. Dịch vụ AI có thể tạm thời không khả dụng.");
  }
};

export const generateSpeech = async (text: string, apiKey: string, voiceName: string = 'Kore'): Promise<string> => {
  const ai = new GoogleGenAI({ apiKey });
  try {
    // Sanitize the text to remove markdown and other formatting that can interfere with TTS.
    const cleanText = text
      .replace(/(\*\*|__)(.*?)\1/g, '$2') // Bold
      .replace(/(\*|_)(.*?)\1/g, '$2')   // Italic
      .replace(/`{1,3}(.*?)`{1,3}/g, '$1') // Inline code and code blocks
      .replace(/\[(.*?)\]\(.*?\)/g, '$1') // Links
      .replace(/^(#+\s*)/gm, '')         // Headers
      .replace(/^>\s*/gm, '')             // Blockquotes
      .replace(/^(\s*(\*|-|\+)\s*)/gm, '') // List bullets
      .replace(/^-{3,}\s*$/gm, '')       // Horizontal rules
      .replace(/<\/?[^>]+(>|$)/g, '')   // HTML tags
      .replace(/(\r\n|\n|\r)/gm, ' ')      // Newlines to spaces
      .replace(/\s+/g, ' ')              // Collapse whitespace
      .trim();
    
    // Check if text is empty after cleaning
    if (!cleanText) return "";

    const response = await retryOperation(async () => {
        return await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: cleanText }] }],
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: voiceName },
                    },
                },
            },
        });
    }, 3, 1500); // Retry 3 times, starting with 1.5s delay

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      return base64Audio;
    } else {
      throw new Error("Phản hồi âm thanh của AI trống hoặc không hợp lệ.");
    }

  } catch (error) {
    console.error("Error calling Gemini TTS API:", error);
    throw new Error("Không thể tạo âm thanh. Vui lòng kiểm tra khóa API của bạn. Dịch vụ AI có thể tạm thời không khả dụng.");
  }
}