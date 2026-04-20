import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function generateEmailContent(type: 'tuition' | 'notification' | 'payment_alert' | 'thank_you', data: any) {
  const model = "gemini-3-flash-preview";
  
  let prompt = "";
  if (type === 'tuition') {
    prompt = `Tạo một email HTML chuyên nghiệp và đẹp thông báo về học phí mới cho học sinh. 
              Thông tin: Học sinh ${data.studentName}, Tuần ${data.week}, Năm ${data.year}, Số tiền ${data.amount.toLocaleString()} VNĐ.
              Yêu cầu: Có màu sắc trang nhã (xanh dương hoặc xám), có bảng thông tin rõ ràng, nút bấm giả định xem chi tiết. Nội dung tiếng Việt.`;
  } else if (type === 'notification') {
    prompt = `Tạo một email HTML chuyên nghiệp thông báo tin tức quan trọng từ lớp học.
              Tiêu đề: ${data.title}
              Nội dung: ${data.content}
              Yêu cầu: Thiết kế hiện đại, sạch sẽ, có icon Lucide (giả lập bằng SVG hoặc ký tự), nội dung tiếng Việt chuyên nghiệp.`;
  } else if (type === 'payment_alert') {
    prompt = `Tạo một email HTML thông báo cho Giáo viên/Admin rằng đã có học sinh thanh toán học phí.
              Học sinh: ${data.studentName} đã gửi bằng chứng thanh toán cho học phí tuần ${data.week} năm ${data.year}.
              Số tiền: ${data.amount.toLocaleString()} VNĐ.
              Yêu cầu: Trang trọng, thông báo admin kiểm tra và duyệt.`;
  } else if (type === 'thank_you') {
    prompt = `Tạo một email HTML cảm ơn học sinh đã hoàn thành học phí.
              Học sinh: ${data.studentName}
              Tuần: ${data.week}
              Năm: ${data.year}
              Yêu cầu: Nội dung vui vẻ, khích lệ, cảm ơn học sinh đã đóng học phí đúng hạn. Thiết kế đẹp với màu xanh lá cây tượng trưng cho sự thành công.`;
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: "Bạn là một trợ lý ảo thiết kế email HTML chuyên nghiệp cho hệ thống quản lý lớp học. Chỉ trả về mã HTML sạch, không có markdown wrapper.",
      }
    });

    return response.text?.replace(/```html|```/g, "").trim() || "<p>Email Content</p>";
  } catch (error) {
    console.error("Gemini Error:", error);
    return `<p>Thông báo từ Lớp Học: ${data.title || 'Cập nhật mới'}</p>`;
  }
}
