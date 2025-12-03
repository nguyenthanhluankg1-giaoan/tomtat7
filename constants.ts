import { SummaryLength, DocumentType } from "./types";

export const LANGUAGES = [
  'Tiếng Việt', 'Tiếng Anh', 'Tiếng Tây Ban Nha', 'Tiếng Pháp', 'Tiếng Đức', 'Tiếng Trung (Giản thể)', 'Tiếng Nhật', 'Tiếng Hàn', 'Tiếng Nga', 'Tiếng Ả Rập',
];

export const VOICE_OPTIONS = [
  { value: 'Kore', label: 'Kore (Nữ - Trầm ấm)' },
  { value: 'Zephyr', label: 'Zephyr (Nữ - Nhẹ nhàng)' },
  { value: 'Puck', label: 'Puck (Nam - Trung tính)' },
  { value: 'Charon', label: 'Charon (Nam - Trầm)' },
  { value: 'Fenrir', label: 'Fenrir (Nam - Mạnh mẽ)' },
];

export const SUMMARY_LENGTH_PROMPT: Record<SummaryLength, string> = {
  [SummaryLength.SHORT]: 'một đoạn văn ngắn gọn, súc tích',
  [SummaryLength.MEDIUM]: 'khoảng 3-4 gạch đầu dòng chính hoặc một đoạn văn dài trung bình',
  [SummaryLength.LONG]: 'một bản tóm tắt chi tiết với nhiều đoạn văn bao gồm tất cả các chủ đề chính',
};

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  [DocumentType.GENERAL]: 'Văn bản thông thường',
  [DocumentType.PARTY]: 'Văn bản Đảng & Chính trị',
};

export const DOCUMENT_TYPE_PROMPT: Record<DocumentType, string> = {
  [DocumentType.GENERAL]: '',
  [DocumentType.PARTY]: `
    Đây là văn bản thuộc lĩnh vực CÔNG TÁC ĐẢNG hoặc CHÍNH TRỊ. 
    Yêu cầu tóm tắt:
    1. VĂN PHONG: Trang trọng, nghiêm túc, chính luận. Sử dụng đúng từ ngữ chuyên ngành (ví dụ: quán triệt, chỉ đạo, nhất trí, nghị quyết, phương hướng, nhiệm vụ trọng tâm...).
    2. CẤU TRÚC:
       - Bối cảnh/Tình hình chung.
       - Quan điểm chỉ đạo, Mục tiêu.
       - Các nhiệm vụ và giải pháp chủ yếu.
    3. LƯU Ý: Giữ lại các số liệu quan trọng, bỏ qua các thủ tục hành chính rườm rà.
  `,
};